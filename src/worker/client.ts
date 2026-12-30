import type { RoomChoice } from '@engine/career/deadlineRoom'
import type {
  CareerSnapshot,
  ContractOffer,
  GMJobTerms,
  LinesUpdate,
  PressTone,
  TeamPracticeState,
  PracticeFocus,
  RetireeRoleId,
  TradeProposal,
  WorkerRequest,
  WorkerRequestBody,
  WorkerResponse,
} from './protocol'
import type { BroadcastContext } from '@engine/story/broadcastStorylines'
import type { TeamTactics } from '@domain'
import type { SquadStatus, TradeStatus } from '@domain/player'
import type { ScoutTarget, ScoutFocus } from '@domain/scouting'
import type { ListAct, ListQuery, PlayerSearchQuery } from '@engine/career/views'

/**
 * Minimal worker surface the client needs; lets tests inject a fake without a
 * browser Worker global.
 */
export interface WorkerLike {
  postMessage(message: unknown): void
  terminate(): void
  onmessage: ((ev: MessageEvent<WorkerResponse>) => void) | null
  onerror?: ((ev: ErrorEvent) => void) | null
}

/** The sim breaking, for the crash log: inside a request (with its stack), or outside one (the worker itself). */
export interface WorkerCrash { message: string; stack?: string }

interface Pending {
  resolve: (res: WorkerResponse) => void
  timer: ReturnType<typeof setTimeout>
  /** News on the way to the answer ('watchOpening'): the request stays open. */
  onOpening?: (o: { share: number; context?: BroadcastContext; clubs?: import('@engine/career/career').MatchClubs }) => void
}

/** Per-request deadline; expiry resolves `{ type: 'error', message: 'timeout' }`. */
const REQUEST_TIMEOUT_MS = 20_000
const WATCH_TIMEOUT_MS = 90_000

/**
 * Promise-based wrapper around the sim worker — one typed method per
 * `WorkerRequestBody` variant. Owns the worker instance and resolves each
 * request against its matching response by `id`. Requests NEVER reject:
 * timeouts and disposal resolve to `{ type: 'error' }` responses so callers
 * have a single failure path (`res.type === 'error'`).
 */
export class SimClient {
  private readonly worker: WorkerLike
  private readonly pending = new Map<number, Pending>()
  private nextId = 1

  constructor(worker?: WorkerLike, onCrash?: (c: WorkerCrash) => void) {
    this.worker =
      worker ??
      (new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' }) as WorkerLike)
    if (onCrash) {
      this.worker.onerror = (ev) => onCrash({
        message: ev.message || 'The sim worker failed to run',
        stack: ev.error instanceof Error && ev.error.stack ? ev.error.stack : `at ${ev.filename || 'sim worker'}:${ev.lineno ?? 0}:${ev.colno ?? 0}`,
      })
    }
    this.worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
      const data: WorkerResponse | undefined = ev.data
      if (!data || typeof data.id !== 'number') return
      if (data.type === 'error' && data.stack) onCrash?.({ message: data.message, stack: data.stack })
      const entry = this.pending.get(data.id)
      if (data.type === 'watchOpening') {
        entry?.onOpening?.({ share: data.share, ...(data.context ? { context: data.context } : {}), ...(data.clubs ? { clubs: data.clubs } : {}) })
        return
      }
      if (entry) {
        clearTimeout(entry.timer)
        this.pending.delete(data.id)
        entry.resolve(data)
      }
    }
  }

  private send(req: WorkerRequestBody, timeoutMs = REQUEST_TIMEOUT_MS, onOpening?: Pending['onOpening']): Promise<WorkerResponse> {
    const id = this.nextId++
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (this.pending.delete(id)) resolve({ id, type: 'error', message: 'timeout' })
      }, timeoutMs)
      this.pending.set(id, { resolve, timer, ...(onOpening ? { onOpening } : {}) })
      this.worker.postMessage({ ...req, id } as WorkerRequest)
    })
  }

  /* ── session ── */

  ping(): Promise<WorkerResponse> {
    return this.send({ type: 'ping' })
  }

  version(): Promise<WorkerResponse> {
    return this.send({ type: 'version' })
  }

  /** The language new game prose is written in (the UI language). */
  setLanguage(lang: string): Promise<WorkerResponse> {
    return this.send({ type: 'setLanguage', lang })
  }

  newLeague(seed: number, teamCount?: number): Promise<WorkerResponse> {
    return this.send(
      teamCount === undefined ? { type: 'newLeague', seed } : { type: 'newLeague', seed, teamCount }
    )
  }

  /** Load a real-roster mod database parsed from the IPC bridge. */
  newLeagueFromMod(mod: unknown, seed: number): Promise<WorkerResponse> {
    return this.send({ type: 'newLeagueFromMod', mod, seed })
  }

  startCareer(teamId: string, startAt?: 'seasonStart' | 'offseason', opts?: { mentor?: boolean; boardCanFire?: boolean; ironmanId?: string; rules?: import('@data/careerRules').CareerRules; fantasy?: boolean; expansion?: boolean }): Promise<WorkerResponse> {
    // The offseason takeover simulates the club's entire year zero inside the
    // worker — give it minutes, not the default request deadline.
    return this.send({
      type: 'startCareer', teamId,
      ...(startAt ? { startAt } : {}),
      ...(opts?.mentor !== undefined ? { mentor: opts.mentor } : {}),
      ...(opts?.boardCanFire === false ? { boardCanFire: false } : {}),
      ...(opts?.ironmanId ? { ironmanId: opts.ironmanId } : {}),
      ...(opts?.rules ? { rules: opts.rules } : {}),
      ...(opts?.fantasy ? { fantasy: true } : {}),
      ...(opts?.expansion ? { expansion: true } : {}),
    }, 300_000)
  }

  /** The clubs as these rules leave them; answers with a teamList. */
  previewRules(rules: import('@data/careerRules').CareerRules): Promise<WorkerResponse> {
    return this.send({ type: 'previewRules', rules }, 120_000)
  }
  /** Open a fantasy draft for the club; the answer carries the whole board. */
  fantasyStart(teamId: string, settings: import('@engine/league/fantasyDraft').FantasySettings, rules?: import('@data/careerRules').CareerRules, resume?: import('@engine/league/fantasyDraft').FantasyResume): Promise<WorkerResponse> {
    return this.send({ type: 'fantasyStart', teamId, settings, ...(rules ? { rules } : {}), ...(resume ? { resume } : {}) }, 120_000)
  }
  fantasyAct(act: import('@engine/league/fantasyDraft').FantasyAct): Promise<WorkerResponse> {
    return this.send({ type: 'fantasyAct', act }, 120_000)
  }
  /** Found a club in the league just built; the answer carries it and the whole expansion board. */
  expansionStart(club: import('@engine/league/expansion').ExpansionClubSpec, rules?: import('@data/careerRules').CareerRules, resume?: import('@engine/league/expansion').ExpansionResume): Promise<WorkerResponse> {
    return this.send({ type: 'expansionStart', club, ...(rules ? { rules } : {}), ...(resume ? { resume } : {}) }, 120_000)
  }
  expansionAct(act: import('@engine/league/expansion').ExpansionAct): Promise<WorkerResponse> {
    return this.send({ type: 'expansionAct', act }, 120_000)
  }

  /** The game's own league of a seed, as a mod database (the roster editor's starting point). */
  leagueDatabase(seed: number): Promise<WorkerResponse> {
    return this.send({ type: 'leagueDatabase', seed }, 120_000)
  }

  /** The open career's own league rules (null = the real ones). */
  careerRules(): Promise<WorkerResponse> {
    return this.send({ type: 'careerRules' })
  }

  /* ── calendar ── */

  /** One day of a run, with the reason when it should end there. */
  simDay(stops: import('@engine/career/simStops').SimStops, opts: { first?: boolean; toGame?: boolean } = {}): Promise<WorkerResponse> {
    return this.send({ type: 'simDay', stops, ...opts })
  }

  advance(days?: number): Promise<WorkerResponse> {
    return this.send(days === undefined ? { type: 'advance' } : { type: 'advance', days })
  }

  advanceToNextGame(): Promise<WorkerResponse> {
    return this.send({ type: 'advanceToNextGame' })
  }

  /** Out of the playoffs: skip ahead by the GM's own choice. */
  skipFreeAgency(): Promise<WorkerResponse> {
    return this.send({ type: 'skipFreeAgency' })
  }

  skipPlayoffs(to: 'round' | 'cup' | 'draft'): Promise<WorkerResponse> {
    return this.send({ type: 'skipPlayoffs', to })
  }

  /** Smart continue: next meaningful stop ('continue' message). */
  continueGame(): Promise<WorkerResponse> {
    return this.send({ type: 'continue' })
  }

  /** `onOpening` hears how far the game is while it is made. A full game on a busy PC may take longer than any other answer. */
  watch(onOpening?: Pending['onOpening']): Promise<WorkerResponse> {
    return this.send({ type: 'watch' }, WATCH_TIMEOUT_MS, onOpening)
  }

  /** DEV ONLY (viewer-truth runner): a pinned exhibition, not applied to the career. */
  devWatchFixture(homeId: string, awayId: string, seed: number, engine: 'classic' | 'agent', priorSeed?: number): Promise<WorkerResponse> {
    return this.send({ type: 'devWatchFixture', homeId, awayId, seed, engine, ...(priorSeed !== undefined ? { priorSeed } : {}) }, 5 * 60_000)
  }

  /** DEV ONLY: search pinned seeds for the ten golden scenarios. */
  devFindScenarios(engine: 'classic' | 'agent', seeds: number[], opponents?: string[]): Promise<WorkerResponse> {
    return this.send(opponents ? { type: 'devFindScenarios', engine, seeds, opponents } : { type: 'devFindScenarios', engine, seeds }, 30 * 60_000)
  }

  /* ── screens ── */

  getDashboard(): Promise<WorkerResponse> {
    return this.send({ type: 'getDashboard' })
  }

  getSquad(): Promise<WorkerResponse> {
    return this.send({ type: 'getSquad' })
  }

  getPlayer(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'getPlayer', playerId })
  }

  getTactics(): Promise<WorkerResponse> {
    return this.send({ type: 'getTactics' })
  }

  getCalendar(): Promise<WorkerResponse> {
    return this.send({ type: 'getCalendar' })
  }

  getSchedule(): Promise<WorkerResponse> {
    return this.send({ type: 'getSchedule' })
  }

  getStandings(): Promise<WorkerResponse> {
    return this.send({ type: 'getStandings' })
  }

  getCompetitions(): Promise<WorkerResponse> {
    return this.send({ type: 'getCompetitions' })
  }

  getInternational(): Promise<WorkerResponse> {
    return this.send({ type: 'getInternational' })
  }

  getNation(nation: string): Promise<WorkerResponse> {
    return this.send({ type: 'getNation', nation })
  }

  getWorldHistory(): Promise<WorkerResponse> {
    return this.send({ type: 'getWorldHistory' })
  }

  /** Watch one game of the live tournament (the watch engine plays it). */
  watchIntlGame(fixtureId: number): Promise<WorkerResponse> {
    return this.send({ type: 'watchIntlGame', fixtureId })
  }

  /** Quick-sim the live tournament's next day. */
  simIntlDay(): Promise<WorkerResponse> {
    return this.send({ type: 'simIntlDay' })
  }

  getDraftRankings(): Promise<WorkerResponse> {
    return this.send({ type: 'getDraftRankings' })
  }

  getDataAnalyst(): Promise<WorkerResponse> {
    return this.send({ type: 'getDataAnalyst' })
  }

  hireDataAnalyst(candidateId: string): Promise<WorkerResponse> {
    return this.send({ type: 'hireDataAnalyst', candidateId })
  }

  getStats(): Promise<WorkerResponse> {
    return this.send({ type: 'getStats' })
  }

  getTrades(): Promise<WorkerResponse> {
    return this.send({ type: 'getTrades' })
  }

  getDraft(): Promise<WorkerResponse> {
    return this.send({ type: 'getDraft' })
  }

  getFinances(): Promise<WorkerResponse> {
    return this.send({ type: 'getFinances' })
  }

  setTicketPricing(tier: 'value' | 'standard' | 'premium'): Promise<WorkerResponse> {
    return this.send({ type: 'setTicketPricing', tier })
  }

  getInbox(): Promise<WorkerResponse> {
    return this.send({ type: 'getInbox' })
  }

  getPlayoffs(): Promise<WorkerResponse> {
    return this.send({ type: 'getPlayoffs' })
  }

  getProjectedPlayoffs(): Promise<WorkerResponse> {
    return this.send({ type: 'getProjectedPlayoffs' })
  }

  getPlayoffStats(year?: number): Promise<WorkerResponse> {
    return this.send(year === undefined ? { type: 'getPlayoffStats' } : { type: 'getPlayoffStats', year })
  }

  getOffseason(): Promise<WorkerResponse> {
    return this.send({ type: 'getOffseason' })
  }

  getDraftLottery(): Promise<WorkerResponse> {
    return this.send({ type: 'getDraftLottery' })
  }

  revealLottery(): Promise<WorkerResponse> {
    return this.send({ type: 'revealLottery' })
  }

  getCombine(): Promise<WorkerResponse> {
    return this.send({ type: 'getCombine' })
  }

  combineInterview(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'combineInterview', playerId })
  }

  getLastBoxScore(): Promise<WorkerResponse> {
    return this.send({ type: 'getLastBoxScore' })
  }

  getMatchDayPreview(): Promise<WorkerResponse> {
    return this.send({ type: 'getMatchDayPreview' })
  }

  getPostgameReceipt(): Promise<WorkerResponse> {
    return this.send({ type: 'getPostgameReceipt' })
  }

  /** Broadcast package: the watched game's pregame context. */
  getBroadcastContext(): Promise<WorkerResponse> {
    return this.send({ type: 'getBroadcastContext' })
  }

  /* ── mutations ── */

  setLines(lines: LinesUpdate): Promise<WorkerResponse> {
    return this.send({ type: 'setLines', lines })
  }

  setTactics(tactics: TeamTactics): Promise<WorkerResponse> {
    return this.send({ type: 'setTactics', tactics })
  }

  saveLineSetup(name: string): Promise<WorkerResponse> {
    return this.send({ type: 'saveLineSetup', name })
  }

  applyLineSetup(name: string): Promise<WorkerResponse> {
    return this.send({ type: 'applyLineSetup', name })
  }

  deleteLineSetup(name: string): Promise<WorkerResponse> {
    return this.send({ type: 'deleteLineSetup', name })
  }

  setLineManagementMode(mode: 'coach' | 'fillGaps'): Promise<WorkerResponse> {
    return this.send({ type: 'setLineManagementMode', mode })
  }

  setMatchEngine(engine: 'classic' | 'agent'): Promise<WorkerResponse> {
    return this.send({ type: 'setMatchEngine', engine })
  }

  markNewsRead(ids: string[]): Promise<WorkerResponse> {
    return this.send({ type: 'markNewsRead', ids })
  }

  /** QoL: file a mail away for `days`; it comes back unread at the top. */
  remindNews(id: string, days: number): Promise<WorkerResponse> {
    return this.send({ type: 'remindNews', id, days })
  }

  /** Ask one of your men in for a word (Dynamics). */
  haveWord(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'haveWord', playerId })
  }

  respondToInteraction(interactionId: string, optionId: string): Promise<WorkerResponse> {
    return this.send({ type: 'respondToInteraction', interactionId, optionId })
  }

  requestInterview(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'requestInterview', playerId })
  }

  requestCoachReport(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'requestCoachReport', playerId })
  }

  getTeamLegends(teamId: string): Promise<WorkerResponse> {
    return this.send({ type: 'getTeamLegends', teamId })
  }

  /** Season Wrapped: a year's cards (omit `year` for the pending event). */
  getWrapped(year?: number): Promise<WorkerResponse> {
    return this.send(year === undefined ? { type: 'getWrapped' } : { type: 'getWrapped', year })
  }

  getYearbook(): Promise<WorkerResponse> {
    return this.send({ type: 'getYearbook' })
  }

  markWrappedSeen(year: number): Promise<WorkerResponse> {
    return this.send({ type: 'markWrappedSeen', year })
  }

  /** The Cup night not watched yet (null = none). */
  getCupNight(): Promise<WorkerResponse> {
    return this.send({ type: 'getCupNight' })
  }

  markCupNightSeen(): Promise<WorkerResponse> {
    return this.send({ type: 'markCupNightSeen' })
  }

  /** The Office (docs/THE-OFFICE.md): collectibles, challenges, the room's state. */
  getOffice(): Promise<WorkerResponse> {
    return this.send({ type: 'getOffice' })
  }

  markOfficeSeen(itemIds?: string[]): Promise<WorkerResponse> {
    return this.send(itemIds ? { type: 'markOfficeSeen', itemIds } : { type: 'markOfficeSeen' })
  }

  /** Achievements (docs/STEAM-DECK.md). */
  getAchievements(): Promise<WorkerResponse> {
    return this.send({ type: 'getAchievements' })
  }

  markAchievementsSeen(ids?: string[]): Promise<WorkerResponse> {
    return this.send(ids ? { type: 'markAchievementsSeen', ids } : { type: 'markAchievementsSeen' })
  }

  /** Card packs (docs/CARD-PACKS.md). */
  getCards(): Promise<WorkerResponse> {
    return this.send({ type: 'getCards' })
  }

  getCardReport(): Promise<WorkerResponse> {
    return this.send({ type: 'getCardReport' })
  }

  openCardPack(packId: string): Promise<WorkerResponse> {
    return this.send({ type: 'openCardPack', packId })
  }

  markCardsSeen(cardIds?: string[]): Promise<WorkerResponse> {
    return this.send(cardIds ? { type: 'markCardsSeen', cardIds } : { type: 'markCardsSeen' })
  }

  swapCardGoal(slot: number): Promise<WorkerResponse> {
    return this.send({ type: 'swapCardGoal', slot })
  }
  chaseCardSet(setId: string | null): Promise<WorkerResponse> {
    return this.send({ type: 'chaseCardSet', setId })
  }

  setCardShowcase(cardIds: string[]): Promise<WorkerResponse> {
    return this.send({ type: 'setCardShowcase', cardIds })
  }

  getDevCamp(): Promise<WorkerResponse> {
    return this.send({ type: 'getDevCamp' })
  }

  getDevCampInvites(): Promise<WorkerResponse> {
    return this.send({ type: 'getDevCampInvites' })
  }

  toggleDevCampInvite(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'toggleDevCampInvite', playerId })
  }

  getCampInvites(): Promise<WorkerResponse> {
    return this.send({ type: 'getCampInvites' })
  }

  toggleCampInvite(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'toggleCampInvite', playerId })
  }

  submitDevCamp(standoutId?: string): Promise<WorkerResponse> {
    return this.send({ type: 'submitDevCamp', ...(standoutId !== undefined ? { standoutId } : {}) })
  }

  setDevCampChoice(playerId: string, choice: string | null): Promise<WorkerResponse> {
    return this.send({ type: 'setDevCampChoice', playerId, choice: choice as never })
  }

  setDevCampFocus(playerId: string, focus: string | null): Promise<WorkerResponse> {
    return this.send({ type: 'setDevCampFocus', playerId, focus })
  }

  skipDevCamp(): Promise<WorkerResponse> {
    return this.send({ type: 'skipDevCamp' })
  }

  getTrainingCamp(): Promise<WorkerResponse> {
    return this.send({ type: 'getTrainingCamp' })
  }

  submitTrainingCamp(placements: Array<{ playerId: string; place: 'nhl' | 'ahl' }>): Promise<WorkerResponse> {
    return this.send({ type: 'submitTrainingCamp', placements })
  }

  setCampLook(playerIds: string[]): Promise<WorkerResponse> {
    return this.send({ type: 'setCampLook', playerIds })
  }

  delegateTrainingCamp(): Promise<WorkerResponse> {
    return this.send({ type: 'delegateTrainingCamp' })
  }

  getOffseasonNeeds(): Promise<WorkerResponse> {
    return this.send({ type: 'getOffseasonNeeds' })
  }

  getFeed(): Promise<WorkerResponse> {
    return this.send({ type: 'getFeed' })
  }

  toggleFollowAuthor(authorId: string): Promise<WorkerResponse> {
    return this.send({ type: 'toggleFollowAuthor', authorId })
  }

  toggleSaveFeedPost(postId: string): Promise<WorkerResponse> {
    return this.send({ type: 'toggleSaveFeedPost', postId })
  }

  getNegotiation(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'getNegotiation', playerId })
  }

  startNegotiation(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'startNegotiation', playerId })
  }

  readNegotiationOffer(playerId: string, offer: ContractOffer): Promise<WorkerResponse> {
    return this.send({ type: 'readNegotiationOffer', playerId, offer })
  }

  delegateNegotiation(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'delegateNegotiation', playerId })
  }

  setProspectLeftUnsigned(playerId: string, left: boolean): Promise<WorkerResponse> {
    return this.send({ type: 'setProspectLeftUnsigned', playerId, left })
  }

  submitNegotiationOffer(playerId: string, offer: ContractOffer): Promise<WorkerResponse> {
    return this.send({ type: 'submitNegotiationOffer', playerId, offer })
  }

  setNegotiationRole(
    playerId: string,
    pitch: 'star' | 'topSix' | 'middleSix' | 'specialist' | 'depth' | 'none' | 'path',
  ): Promise<WorkerResponse> {
    return this.send({ type: 'setNegotiationRole', playerId, pitch })
  }

  setNegotiationHelp(playerId: string, on: boolean): Promise<WorkerResponse> {
    return this.send({ type: 'setNegotiationHelp', playerId, on })
  }

  askStance(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'askStance', playerId })
  }

  getFaHub(): Promise<WorkerResponse> {
    return this.send({ type: 'getFaHub' })
  }

  toggleFaShortlist(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'toggleFaShortlist', playerId })
  }

  askFaAgent(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'askFaAgent', playerId })
  }

  submitFaOffer(playerId: string, salary: number, years: number): Promise<WorkerResponse> {
    return this.send({ type: 'submitFaOffer', playerId, salary, years })
  }

  /** Pull an offer that is out with a free agent's camp. */
  withdrawFaOffer(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'withdrawFaOffer', playerId })
  }

  getRfaBoard(): Promise<WorkerResponse> {
    return this.send({ type: 'getRfaBoard' })
  }

  submitOfferSheet(playerId: string, salary: number, years: number): Promise<WorkerResponse> {
    return this.send({ type: 'submitOfferSheet', playerId, salary, years })
  }

  /** docs/ROLES.md: role null = back to his natural role; duty null = support; omit either to leave it. */
  setLineRole(playerId: string, change: { role?: import('@domain').SkaterRole | null; duty?: import('@domain').Duty | null }): Promise<WorkerResponse> {
    return this.send({ type: 'setLineRole', playerId, ...change })
  }

  setSquadStatus(playerId: string, status: SquadStatus | null): Promise<WorkerResponse> {
    return this.send({ type: 'setSquadStatus', playerId, status })
  }

  getRoleBoard(): Promise<WorkerResponse> {
    return this.send({ type: 'getRoleBoard' })
  }

  /** Work queue L: every prospect in the system, wherever he plays. */
  getProspectSystem(): Promise<WorkerResponse> {
    return this.send({ type: 'getProspectSystem' })
  }

  /** Bring a prospect to the big club or the farm, by the rules. */
  callProspect(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'callProspect', playerId })
  }

  adviseProspect(playerId: string, teamId: string | null): Promise<WorkerResponse> {
    return this.send({ type: 'adviseProspect', playerId, teamId })
  }

  moveProspect(playerId: string, to: 'nhl' | 'ahl'): Promise<WorkerResponse> {
    return this.send({ type: 'moveProspect', playerId, to })
  }

  getRosterPlan(): Promise<WorkerResponse> {
    return this.send({ type: 'getRosterPlan' })
  }

  setRosterPlan(change: import('@engine/career/prospectSystem').RosterPlanChange): Promise<WorkerResponse> {
    return this.send({ type: 'setRosterPlan', change })
  }

  autoAssignSquadRoles(overwrite = false): Promise<WorkerResponse> {
    return this.send({ type: 'autoAssignSquadRoles', overwrite })
  }

  /** Roles gate (T): set this season's roles (optionally letting the staff fill the empty ones). */
  confirmSquadRoles(fillUnset = false): Promise<WorkerResponse> {
    return this.send({ type: 'confirmSquadRoles', fillUnset })
  }

  setTradeStatus(playerId: string, status: TradeStatus | null): Promise<WorkerResponse> {
    return this.send({ type: 'setTradeStatus', playerId, status })
  }

  getLeadership(): Promise<WorkerResponse> {
    return this.send({ type: 'getLeadership' })
  }

  /** #90: the GM's media-circuit standing with each named pundit. */
  getMediaCircuit(): Promise<WorkerResponse> {
    return this.send({ type: 'getMediaCircuit' })
  }

  setCaptain(playerId: string | null): Promise<WorkerResponse> {
    return this.send({ type: 'setCaptain', playerId })
  }

  /** Beat-gate escape: let the head coach name the captain (B2.2). */
  nameCaptainByCoach(): Promise<WorkerResponse> {
    return this.send({ type: 'nameCaptainByCoach' })
  }

  toggleAlternate(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'toggleAlternate', playerId })
  }

  setJerseyNumber(playerId: string, number: number | null): Promise<WorkerResponse> {
    return this.send({ type: 'setJerseyNumber', playerId, number })
  }

  askClubApproachNtc(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'askClubApproachNtc', playerId })
  }

  askAgentWaiveNtc(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'askAgentWaiveNtc', playerId })
  }

  askPlayerTradeList(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'askPlayerTradeList', playerId })
  }

  getTeamDynamics(teamId: string): Promise<WorkerResponse> {
    return this.send({ type: 'getTeamDynamics', teamId })
  }

  getMedical(): Promise<WorkerResponse> {
    return this.send({ type: 'getMedical' })
  }

  restPlayer(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'restPlayer', playerId })
  }

  /** #157: place a long-term-injured player on LTIR (cap relief) / activate off it. */
  placeOnLtir(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'placeOnLtir', playerId })
  }

  activateFromLtir(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'activateFromLtir', playerId })
  }

  getDevelopment(): Promise<WorkerResponse> {
    return this.send({ type: 'getDevelopment' })
  }

  getSquadPlanner(): Promise<WorkerResponse> {
    return this.send({ type: 'getSquadPlanner' })
  }

  getLeagueComparison(): Promise<WorkerResponse> {
    return this.send({ type: 'getLeagueComparison' })
  }

  getPlayoffOdds(): Promise<WorkerResponse> {
    return this.send({ type: 'getPlayoffOdds' })
  }

  getStaffMeetingSummary(): Promise<WorkerResponse> {
    return this.send({ type: 'getStaffMeetingSummary' })
  }

  getStaffMeeting(): Promise<WorkerResponse> {
    return this.send({ type: 'getStaffMeeting' })
  }

  submitStaffMeeting(choices: Record<string, string>): Promise<WorkerResponse> {
    return this.send({ type: 'submitStaffMeeting', choices })
  }

  delegateStaffMeeting(): Promise<WorkerResponse> {
    return this.send({ type: 'delegateStaffMeeting' })
  }

  answerStaffQuestion(proposalId: string, optionId: string): Promise<WorkerResponse> {
    return this.send({ type: 'answerStaffQuestion', proposalId, optionId })
  }

  pressStaff(proposalId: string, speakerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'pressStaff', proposalId, speakerId })
  }

  setStaffMeetingMode(mode: 'weekly' | 'onDemand' | 'delegate'): Promise<WorkerResponse> {
    return this.send({ type: 'setStaffMeetingMode', mode })
  }
  /** THE WEEK: this week's practice load; null hands it back to the staff. */
  setWeekLoad(load: 'push' | 'standard' | 'light' | null): Promise<WorkerResponse> {
    return this.send({ type: 'setWeekLoad', load })
  }

  getScoutMeeting(): Promise<WorkerResponse> {
    return this.send({ type: 'getScoutMeeting' })
  }

  submitScoutMeeting(choices: Record<string, string>): Promise<WorkerResponse> {
    return this.send({ type: 'submitScoutMeeting', choices })
  }

  delegateScoutMeeting(): Promise<WorkerResponse> {
    return this.send({ type: 'delegateScoutMeeting' })
  }

  getPreDraftMeeting(): Promise<WorkerResponse> {
    return this.send({ type: 'getPreDraftMeeting' })
  }

  submitPreDraftMeeting(choices: Record<string, string>): Promise<WorkerResponse> {
    return this.send({ type: 'submitPreDraftMeeting', choices })
  }

  delegatePreDraftMeeting(): Promise<WorkerResponse> {
    return this.send({ type: 'delegatePreDraftMeeting' })
  }

  getStaffMarket(): Promise<WorkerResponse> {
    return this.send({ type: 'getStaffMarket' })
  }

  offerStaffJob(candidateId: string, salary: number, years: number, replacesId?: string): Promise<WorkerResponse> {
    return this.send({ type: 'offerStaffJob', candidateId, salary, years, ...(replacesId ? { replacesId } : {}) })
  }

  starStaffMan(candidateId: string): Promise<WorkerResponse> {
    return this.send({ type: 'starStaffMan', candidateId })
  }

  getRetireeMarket(): Promise<WorkerResponse> {
    return this.send({ type: 'getRetireeMarket' })
  }

  callOldPlayer(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'callOldPlayer', playerId })
  }

  hireRetiree(playerId: string, role: RetireeRoleId): Promise<WorkerResponse> {
    return this.send({ type: 'hireRetiree', playerId, role })
  }

  adviserJob(kind: 'kid' | 'talk' | 'word', playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'adviserJob', kind, playerId })
  }

  adviserStay(): Promise<WorkerResponse> {
    return this.send({ type: 'adviserStay' })
  }

  adviserLetGo(): Promise<WorkerResponse> {
    return this.send({ type: 'adviserLetGo' })
  }

  getCoachMarket(): Promise<WorkerResponse> {
    return this.send({ type: 'getCoachMarket' })
  }

  fireCoach(): Promise<WorkerResponse> {
    return this.send({ type: 'fireCoach' })
  }

  /** Staff deals: the screen, and each thing the GM can do on it. */
  getStaffDeals(): Promise<WorkerResponse> {
    return this.send({ type: 'getStaffDeals' })
  }
  offerStaffDeal(staffId: string, salary: number, years: number): Promise<WorkerResponse> {
    return this.send({ type: 'offerStaffDeal', staffId, salary, years })
  }
  letStaffGo(staffId: string): Promise<WorkerResponse> {
    return this.send({ type: 'letStaffGo', staffId })
  }
  hireStaff(role: import('@engine/career/views').StaffDealRole, candidateId: string, replacesId?: string): Promise<WorkerResponse> {
    return this.send({ type: 'hireStaff', role, candidateId, ...(replacesId ? { replacesId } : {}) })
  }
  agmStaffDeals(staffId?: string): Promise<WorkerResponse> {
    return this.send({ type: 'agmStaffDeals', ...(staffId ? { staffId } : {}) })
  }
  setStaffDealsMode(mode: 'gm' | 'agm'): Promise<WorkerResponse> {
    return this.send({ type: 'setStaffDealsMode', mode })
  }
  /** Who holds each job the GM can give away. */
  getDelegation(): Promise<WorkerResponse> {
    return this.send({ type: 'getDelegation' })
  }
  closeStaffDesk(role: import('@engine/career/views').StaffDealRole): Promise<WorkerResponse> {
    return this.send({ type: 'closeStaffDesk', role })
  }

  hireCoach(coachId: string): Promise<WorkerResponse> {
    return this.send({ type: 'hireCoach', coachId })
  }

  getClubInfo(teamId?: string): Promise<WorkerResponse> {
    return this.send(teamId !== undefined ? { type: 'getClubInfo', teamId } : { type: 'getClubInfo' })
  }

  getLeagueStatTable(teamId?: string): Promise<WorkerResponse> {
    return this.send(teamId ? { type: 'getLeagueStatTable', teamId } : { type: 'getLeagueStatTable' })
  }

  suggestToCoach(direction: string): Promise<WorkerResponse> {
    return this.send({ type: 'suggestToCoach', direction })
  }

  getAgenda(): Promise<WorkerResponse> {
    return this.send({ type: 'getAgenda' })
  }

  markForMeeting(playerId: string, topic: string): Promise<WorkerResponse> {
    return this.send({ type: 'markForMeeting', playerId, topic })
  }

  discussAgendaItem(itemId: string): Promise<WorkerResponse> {
    return this.send({ type: 'discussAgendaItem', itemId })
  }

  proposeTrade(proposal: TradeProposal): Promise<WorkerResponse> {
    return this.send({ type: 'proposeTrade', proposal })
  }

  assessTrade(proposal: TradeProposal): Promise<WorkerResponse> {
    return this.send({ type: 'assessTrade', proposal })
  }

  evaluateTradeDraft(proposal: TradeProposal): Promise<WorkerResponse> {
    return this.send({ type: 'evaluateTradeDraft', proposal })
  }

  gaugeTradeInterest(proposal: TradeProposal): Promise<WorkerResponse> {
    return this.send({ type: 'gaugeTradeInterest', proposal })
  }

  askAboutPlayer(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'askAboutPlayer', playerId })
  }

  shopAround(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'shopAround', playerId })
  }

  getPhone(): Promise<WorkerResponse> { return this.send({ type: 'getPhone' }) }
  getPhoneThread(threadId: string): Promise<WorkerResponse> { return this.send({ type: 'getPhoneThread', threadId }) }
  getPhoneBook(): Promise<WorkerResponse> { return this.send({ type: 'getPhoneBook' }) }
  phoneAnswer(talkId: string, optionId: string): Promise<WorkerResponse> { return this.send({ type: 'phoneAnswer', talkId, optionId }) }
  phoneStart(threadId: string, story: string): Promise<WorkerResponse> { return this.send({ type: 'phoneStart', threadId, story }) }
  phoneCall(talkId: string, act: 'take' | 'letGo'): Promise<WorkerResponse> { return this.send({ type: 'phoneCall', talkId, act }) }
  phoneRead(threadId: string): Promise<WorkerResponse> { return this.send({ type: 'phoneRead', threadId }) }
  setPhoneRules(reach: 'all' | 'work' | 'urgent', agmTakesCalls: boolean): Promise<WorkerResponse> { return this.send({ type: 'setPhoneRules', reach, agmTakesCalls }) }

  /** The assistant GM brings him up in so many days; 0 takes it back. */
  phoneRemind(threadId: string, days: number): Promise<WorkerResponse> { return this.send({ type: 'phoneRemind', threadId, days }) }
  phoneKeep(act: 'pin' | 'unpin' | 'archive' | 'restore' | 'readAll' | 'archiveOld', threadId?: string): Promise<WorkerResponse> { return this.send({ type: 'phoneKeep', act, ...(threadId ? { threadId } : {}) }) }
  getLineupRules(): Promise<WorkerResponse> { return this.send({ type: 'getLineupRules' }) }
  phoneRule(ask: import('@engine/league/lineupRules').LineupRuleAsk): Promise<WorkerResponse> { return this.send({ type: 'phoneRule', ask }) }
  getCoachWhy(): Promise<WorkerResponse> { return this.send({ type: 'getCoachWhy' }) }
  phoneWhy(playerId?: string): Promise<WorkerResponse> { return this.send({ type: 'phoneWhy', ...(playerId ? { playerId } : {}) }) }
  coachTry(playerId: string, once: boolean): Promise<WorkerResponse> { return this.send({ type: 'coachTry', playerId, once }) }
  undoCoachLines(): Promise<WorkerResponse> { return this.send({ type: 'undoCoachLines' }) }
  phoneRuleOff(ruleId: string): Promise<WorkerResponse> { return this.send({ type: 'phoneRuleOff', ruleId }) }

  getTradeTexts(teamId: string): Promise<WorkerResponse> {
    return this.send({ type: 'getTradeTexts', teamId })
  }

  shopPlayer(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'shopPlayer', playerId })
  }

  acceptTrade(offerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'acceptTrade', offerId })
  }

  rejectTrade(offerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'rejectTrade', offerId })
  }

  /** A6 escape hatch: the AGM passes on every standing offer in one click. */
  declineAllTradeOffers(): Promise<WorkerResponse> {
    return this.send({ type: 'declineAllTradeOffers' })
  }

  resignPlayer(playerId: string, salary: number, years: number): Promise<WorkerResponse> {
    return this.send({ type: 'resignPlayer', playerId, salary, years })
  }

  releasePlayer(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'releasePlayer', playerId })
  }

  signFreeAgent(playerId: string, salary: number, years: number): Promise<WorkerResponse> {
    return this.send({ type: 'signFreeAgent', playerId, salary, years })
  }

  draftPlayer(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'draftPlayer', playerId })
  }

  matchOfferSheet(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'matchOfferSheet', playerId })
  }

  declineOfferSheet(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'declineOfferSheet', playerId })
  }

  submitResignOffer(playerId: string, salary: number, years: number): Promise<WorkerResponse> {
    return this.send({ type: 'submitResignOffer', playerId, salary, years })
  }

  acceptResignCounter(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'acceptResignCounter', playerId })
  }

  tenderQualifyingOffer(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'tenderQualifyingOffer', playerId })
  }

  dismissFarmDepth(): Promise<WorkerResponse> {
    return this.send({ type: 'dismissFarmDepth' })
  }

  declineQualifyingOffer(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'declineQualifyingOffer', playerId })
  }

  getWaiverWire(): Promise<WorkerResponse> {
    return this.send({ type: 'getWaiverWire' })
  }

  getLeagueWire(): Promise<WorkerResponse> {
    return this.send({ type: 'getLeagueWire' })
  }

  getGMProfile(): Promise<WorkerResponse> {
    return this.send({ type: 'getGMProfile' })
  }

  getGMJobMarket(): Promise<WorkerResponse> {
    return this.send({ type: 'getGMJobMarket' })
  }

  getGMRelationships(): Promise<WorkerResponse> {
    return this.send({ type: 'getGMRelationships' })
  }

  getGMLegacy(): Promise<WorkerResponse> {
    return this.send({ type: 'getGMLegacy' })
  }

  setMentorEnabled(on: boolean): Promise<WorkerResponse> {
    return this.send({ type: 'setMentorEnabled', on })
  }

  dismissMentorTip(tipId: string): Promise<WorkerResponse> {
    return this.send({ type: 'dismissMentorTip', tipId })
  }

  getStorylines(): Promise<WorkerResponse> {
    return this.send({ type: 'getStorylines' })
  }

  getMentorships(): Promise<WorkerResponse> {
    return this.send({ type: 'getMentorships' })
  }

  assignMentor(menteeId: string, mentorId: string): Promise<WorkerResponse> {
    return this.send({ type: 'assignMentor', menteeId, mentorId })
  }

  clearMentor(menteeId: string): Promise<WorkerResponse> {
    return this.send({ type: 'clearMentor', menteeId })
  }

  getClubDirection(): Promise<WorkerResponse> {
    return this.send({ type: 'getClubDirection' })
  }

  setClubDirection(direction: 'compete' | 'retool' | 'rebuild'): Promise<WorkerResponse> {
    return this.send({ type: 'setClubDirection', direction })
  }

  getFanbase(): Promise<WorkerResponse> {
    return this.send({ type: 'getFanbase' })
  }

  getSponsors(): Promise<WorkerResponse> {
    return this.send({ type: 'getSponsors' })
  }

  acceptGMJob(teamId: string, terms?: GMJobTerms): Promise<WorkerResponse> {
    return this.send({ type: 'acceptGMJob', teamId, ...(terms ? { terms } : {}) })
  }

  getGMInterview(teamId: string): Promise<WorkerResponse> {
    return this.send({ type: 'getGMInterview', teamId })
  }

  interviewGMJob(teamId: string, answers: Record<string, string>): Promise<WorkerResponse> {
    return this.send({ type: 'interviewGMJob', teamId, answers })
  }

  answerGMExtension(action: 'sign' | 'ask' | 'decline' | 'rollover', ask?: NonNullable<GMJobTerms['ask']>): Promise<WorkerResponse> {
    return this.send({ type: 'answerGMExtension', action, ...(ask ? { ask } : {}) })
  }

  resignGM(): Promise<WorkerResponse> {
    return this.send({ type: 'resignGM' })
  }

  retireGM(): Promise<WorkerResponse> {
    return this.send({ type: 'retireGM' })
  }

  setWjRelease(playerId: string, decision: 'loan' | 'keep'): Promise<WorkerResponse> {
    return this.send({ type: 'setWjRelease', playerId, decision })
  }

  setBoardCanFire(on: boolean): Promise<WorkerResponse> {
    return this.send({ type: 'setBoardCanFire', on })
  }

  leaveIronman(): Promise<WorkerResponse> {
    return this.send({ type: 'leaveIronman' })
  }

  getOwnerRequest(): Promise<WorkerResponse> {
    return this.send({ type: 'getOwnerRequest' })
  }

  respondOwnerRequest(accept: boolean): Promise<WorkerResponse> {
    return this.send({ type: 'respondOwnerRequest', accept })
  }

  claimWaiver(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'claimWaiver', playerId })
  }

  simNextPick(): Promise<WorkerResponse> {
    return this.send({ type: 'simNextPick' })
  }

  advanceDraft(): Promise<WorkerResponse> {
    return this.send({ type: 'advanceDraft' })
  }

  autoDraft(): Promise<WorkerResponse> {
    return this.send({ type: 'autoDraft' })
  }

  advanceOffseason(): Promise<WorkerResponse> {
    return this.send({ type: 'advanceOffseason' })
  }

  /* ── persistence ── */

  exportSave(saveName: string): Promise<WorkerResponse> {
    return this.send({ type: 'exportSave', saveName })
  }

  importSave(snapshot: CareerSnapshot): Promise<WorkerResponse> {
    return this.send({ type: 'importSave', snapshot })
  }

  /* ── scouting ── */

  getScouting(): Promise<WorkerResponse> {
    return this.send({ type: 'getScouting' })
  }

  getScoutProfile(scoutId: string): Promise<WorkerResponse> {
    return this.send({ type: 'getScoutProfile', scoutId })
  }

  assignScout(
    scoutId: string, target: ScoutTarget, focus?: ScoutFocus,
    positionFilter?: 'any' | 'F' | 'D' | 'G', minPotentialStars?: number,
  ): Promise<WorkerResponse> {
    return this.send({
      type: 'assignScout', scoutId, target,
      ...(focus ? { focus } : {}),
      ...(positionFilter !== undefined ? { positionFilter } : {}),
      ...(minPotentialStars !== undefined ? { minPotentialStars } : {}),
    })
  }

  getBoxScoreFor(gameId: string): Promise<WorkerResponse> {
    return this.send({ type: 'getBoxScoreFor', gameId })
  }

  getHighlightClip(momentId: string): Promise<WorkerResponse> {
    return this.send({ type: 'getHighlightClip', momentId })
  }

  acceptArbitration(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'acceptArbitration', playerId })
  }

  settleArbitration(playerId: string, years: 1 | 2): Promise<WorkerResponse> {
    return this.send({ type: 'settleArbitration', playerId, years })
  }

  electArbitration(playerId: string, years: 1 | 2): Promise<WorkerResponse> {
    return this.send({ type: 'electArbitration', playerId, years })
  }

  walkArbitration(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'walkArbitration', playerId })
  }

  buyoutPlayer(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'buyoutPlayer', playerId })
  }

  searchAll(query: string): Promise<WorkerResponse> {
    return this.send({ type: 'searchAll', query })
  }

  getNameIndex(): Promise<WorkerResponse> {
    return this.send({ type: 'getNameIndex' })
  }

  getWarRoom(): Promise<WorkerResponse> {
    return this.send({ type: 'getWarRoom' })
  }

  getDeadlineDay(): Promise<WorkerResponse> {
    return this.send({ type: 'getDeadlineDay' })
  }

  deadlineAdvance(to: 'block' | 'buzzer' | number, delegate = false): Promise<WorkerResponse> {
    return this.send({ type: 'deadlineAdvance', to, ...(delegate ? { delegate: true } : {}) })
  }

  /** Answer a question in the deadline room. */
  deadlineAnswer(questionId: string, choice: RoomChoice): Promise<WorkerResponse> {
    return this.send({ type: 'deadlineAnswer', questionId, choice })
  }

  deadlineWatch(playerId: string, on: boolean): Promise<WorkerResponse> {
    return this.send({ type: 'deadlineWatch', playerId, on })
  }

  getSeasonReview(): Promise<WorkerResponse> {
    return this.send({ type: 'getSeasonReview' })
  }

  submitSeasonReview(choice: string): Promise<WorkerResponse> {
    return this.send({ type: 'submitSeasonReview', choice })
  }

  getBoardMeeting(): Promise<WorkerResponse> {
    return this.send({ type: 'getBoardMeeting' })
  }

  submitBoardMeeting(choices: Record<string, string>): Promise<WorkerResponse> {
    return this.send({ type: 'submitBoardMeeting', choices })
  }

  autoAssignScouts(): Promise<WorkerResponse> {
    return this.send({ type: 'autoAssignScouts' })
  }

  hireScout(candidateId: string): Promise<WorkerResponse> {
    return this.send({ type: 'hireScout', candidateId })
  }

  bookScoutTrip(scoutId: string, event: 'worldJuniors' | 'u18Worlds' | 'u18Summer' | 'combine' | 'playoffs', competitionId?: string): Promise<WorkerResponse> {
    return this.send({ type: 'bookScoutTrip', scoutId, event, ...(competitionId ? { competitionId } : {}) })
  }

  goSeeProspect(playerId: string, on: boolean): Promise<WorkerResponse> {
    return this.send({ type: 'goSeeProspect', playerId, on })
  }

  backProspect(playerId: string, on: boolean): Promise<WorkerResponse> {
    return this.send({ type: 'backProspect', playerId, on })
  }

  setBoardLean(scoutId: string | null): Promise<WorkerResponse> {
    return this.send({ type: 'setBoardLean', scoutId })
  }

  cancelScoutTrip(scoutId: string): Promise<WorkerResponse> {
    return this.send({ type: 'cancelScoutTrip', scoutId })
  }

  fireScout(scoutId: string): Promise<WorkerResponse> {
    return this.send({ type: 'fireScout', scoutId })
  }

  shortlistProspect(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'shortlistProspect', playerId })
  }
  unshortlistProspect(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'unshortlistProspect', playerId })
  }
  dismissProspect(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'dismissProspect', playerId })
  }
  toggleWatchPlayer(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'toggleWatchPlayer', playerId })
  }
  setWatchNote(playerId: string, note: string): Promise<WorkerResponse> {
    return this.send({ type: 'setWatchNote', playerId, note })
  }
  getWatching(): Promise<WorkerResponse> {
    return this.send({ type: 'getWatching' })
  }
  toggleWatching(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'toggleWatching', playerId })
  }
  removeWatching(playerIds: string[]): Promise<WorkerResponse> {
    return this.send({ type: 'removeWatching', playerIds })
  }
  markWatchingSeen(playerIds?: string[]): Promise<WorkerResponse> {
    return this.send(playerIds ? { type: 'markWatchingSeen', playerIds } : { type: 'markWatchingSeen' })
  }
  restoreWatching(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'restoreWatching', playerId })
  }
  setWatchingMail(on: boolean): Promise<WorkerResponse> {
    return this.send({ type: 'setWatchingMail', on })
  }
  getPlayerLists(query: ListQuery): Promise<WorkerResponse> {
    return this.send({ type: 'getPlayerLists', query })
  }
  /** With `view`, the answer is the lists after the change; without, just whether it worked. */
  listAct(act: ListAct, view?: ListQuery): Promise<WorkerResponse> {
    return this.send({ type: 'listAct', act, ...(view ? { view } : {}) })
  }
  getListMenu(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'getListMenu', playerId })
  }
  getListCompare(playerIds: string[]): Promise<WorkerResponse> {
    return this.send({ type: 'getListCompare', playerIds })
  }
  searchPlayers(query: PlayerSearchQuery): Promise<WorkerResponse> {
    return this.send({ type: 'searchPlayers', query })
  }
  rescoutProspect(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'rescoutProspect', playerId })
  }
  /** Playtest #10: release the scout-digest hold (interacted or delegated). */
  resolveScoutDigest(): Promise<WorkerResponse> {
    return this.send({ type: 'resolveScoutDigest' })
  }

  /* ── story layer ── */

  getHistory(): Promise<WorkerResponse> {
    return this.send({ type: 'getHistory' })
  }

  getLockerRoom(): Promise<WorkerResponse> {
    return this.send({ type: 'getLockerRoom' })
  }

  getTentpoles(): Promise<WorkerResponse> {
    return this.send({ type: 'getTentpoles' })
  }

  /* ── press corps ── */

  getPressJob(): Promise<WorkerResponse> {
    return this.send({ type: 'getPressJob' })
  }

  submitPressArticle(args: {
    jobId: string
    headline: string
    body: string
    byline: string
    model: string
  }): Promise<WorkerResponse> {
    return this.send({ type: 'submitPressArticle', ...args })
  }

  skipPressJob(jobId: string): Promise<WorkerResponse> {
    return this.send({ type: 'skipPressJob', jobId })
  }

  getPresser(): Promise<WorkerResponse> {
    return this.send({ type: 'getPresser' })
  }

  answerPresser(answer: string, tone: PressTone, optionId?: string): Promise<WorkerResponse> {
    return this.send({ type: 'answerPresser', answer, tone, ...(optionId ? { optionId } : {}) })
  }

  /** MEDIA-BEAT: a club's beat outlet (default: yours). */
  getBeat(teamId?: string): Promise<WorkerResponse> {
    return this.send({ type: 'getBeat', ...(teamId ? { teamId } : {}) })
  }

  /* ── EHM plumbing modules (Wave 3) ── */

  /** AGM depth chart and category bests. */
  getReport(): Promise<WorkerResponse> {
    return this.send({ type: 'getReport' })
  }

  /** Practice state + auto-suggestion. */
  getPractice(): Promise<WorkerResponse> {
    return this.send({ type: 'getPractice' })
  }

  /** Overwrite the team practice state. */
  setPractice(state: TeamPracticeState): Promise<WorkerResponse> {
    return this.send({ type: 'setPractice', state })
  }

  /** Toggle a player's healthy-scratch status. */
  toggleScratch(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'toggleScratch', playerId })
  }

  /** Set (or clear) a per-player individual focus override. */
  recommendPlayerFocuses(): Promise<WorkerResponse> {
    return this.send({ type: 'recommendPlayerFocuses' })
  }

  setPlayerFocusDrill(playerId: string, focus: PracticeFocus | null): Promise<WorkerResponse> {
    return this.send({ type: 'setPlayerFocusDrill', playerId, focus })
  }

  /** League-wide top-N leaderboards. */
  getLeagueLeaders(topN?: number): Promise<WorkerResponse> {
    return topN !== undefined
      ? this.send({ type: 'getLeagueLeaders', topN })
      : this.send({ type: 'getLeagueLeaders' })
  }

  /** Team leaders right-rail panel. */
  getTeamLeaders(): Promise<WorkerResponse> {
    return this.send({ type: 'getTeamLeaders' })
  }

  /**
   * Apply the coach's style suggestion to the user team's current tactics.
   * Only fields present in `suggestedTactics` are overwritten (additive merge).
   */
  applyCoachSuggestion(suggestedTactics: Partial<TeamTactics>): Promise<WorkerResponse> {
    return this.send({ type: 'applyCoachSuggestion', suggestedTactics })
  }

  /** Ask the head coach to build the full lineup. Returns a LinesView for the UI draft. */
  coachSetLines(): Promise<WorkerResponse> {
    return this.send({ type: 'coachSetLines' })
  }

  /* ── franchise drama + League hub (Wave 4) ── */

  /** Owner/board mandate, confidence, patience, hot-seat status. */
  getBoard(): Promise<WorkerResponse> {
    return this.send({ type: 'getBoard' })
  }

  /** All current rivalries sorted by intensity. */
  getRivalries(): Promise<WorkerResponse> {
    return this.send({ type: 'getRivalries' })
  }

  /** Team special-teams table (PP% / PK%). */
  getLeagueStats(): Promise<WorkerResponse> {
    return this.send({ type: 'getLeagueStats' })
  }

  /** Recent transactions, most recent first. */
  getTransactions(limit?: number): Promise<WorkerResponse> {
    return limit !== undefined
      ? this.send({ type: 'getTransactions', limit })
      : this.send({ type: 'getTransactions' })
  }

  /** Scoreboard for a given day (defaults to current day). */
  getScoreboard(day?: number): Promise<WorkerResponse> {
    return day !== undefined
      ? this.send({ type: 'getScoreboard', day })
      : this.send({ type: 'getScoreboard' })
  }

  /* ── AHL farm system ── */

  /** League-wide AHL standings. */
  getAhlStandings(): Promise<WorkerResponse> {
    return this.send({ type: 'getAhlStandings' })
  }

  /** User's AHL affiliate roster. */
  getAhlSquad(): Promise<WorkerResponse> {
    return this.send({ type: 'getAhlSquad' })
  }

  /** Recall an AHL player to the user's NHL roster. */
  callUp(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'callUp', playerId })
  }

  /** Assign an NHL player to the user's AHL affiliate. */
  getLowerFarm(): Promise<WorkerResponse> {
    return this.send({ type: 'getLowerFarm' })
  }

  sendLower(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'sendLower', playerId })
  }

  recallLower(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'recallLower', playerId })
  }

  sendDown(playerId: string): Promise<WorkerResponse> {
    return this.send({ type: 'sendDown', playerId })
  }

  /** Auto-apply the coach's recommended NHL roster (call-ups + send-downs). */
  /** Bar B2.2: the AGM signs league-minimum cover for a lineup that cannot
   *  legally be dressed — the one-click way out of the lineup gate. */
  signEmergencyCover(): Promise<WorkerResponse> {
    return this.send({ type: 'signEmergencyCover' })
  }
  /** The GM's own button at the free-agency roster stop. */
  signEmergencyRoster(): Promise<WorkerResponse> {
    return this.send({ type: 'signEmergencyRoster' })
  }
  /** The GM has read the undecided-RFA list. */
  answerJulyFirstPrompt(): Promise<WorkerResponse> {
    return this.send({ type: 'answerJulyFirstPrompt' })
  }

  setCoachRoster(): Promise<WorkerResponse> {
    return this.send({ type: 'setCoachRoster' })
  }

  undoCoachRoster(): Promise<WorkerResponse> {
    return this.send({ type: 'undoCoachRoster' })
  }

  /** Six-axis radar comparison for two players (Phase C compare UI). */
  compareRadar(playerIdA: string, playerIdB: string): Promise<WorkerResponse> {
    return this.send({ type: 'compareRadar', playerIdA, playerIdB })
  }

  /** Data Hub: xG model analytics (per-team rates + percentiles, player leaders). */
  getNumbersHub(): Promise<WorkerResponse> {
    return this.send({ type: 'getNumbersHub' })
  }
  requestNumbersReport(kind: 'team' | 'player' | 'compare', ids: string[]): Promise<WorkerResponse> {
    return this.send({ type: 'requestNumbersReport', kind, ids })
  }
  getDataHub(): Promise<WorkerResponse> {
    return this.send({ type: 'getDataHub' })
  }

  /** Team Data Hub: category-level analytics for one club. */
  getTeamDataHub(teamId: string): Promise<WorkerResponse> {
    return this.send({ type: 'getTeamDataHub', teamId })
  }

  /* ── Team browser (task #31: EHM team-nav arrows) ── */

  /** All NHL teams + AHL affiliates for the team-nav dropdown. */
  getLeagueTeams(): Promise<WorkerResponse> {
    return this.send({ type: 'getLeagueTeams' })
  }

  /** faceId -> the club its player is on today. */
  setFacePool(index: unknown): Promise<WorkerResponse> {
    return this.send({ type: 'setFacePool', index })
  }

  getFaceClubs(): Promise<WorkerResponse> {
    return this.send({ type: 'getFaceClubs' })
  }

  /** Squad for any team (read-only). */
  getTeamSquad(teamId: string): Promise<WorkerResponse> {
    return this.send({ type: 'getTeamSquad', teamId })
  }

  /** Schedule for any team. */
  getTeamSchedule(teamId: string): Promise<WorkerResponse> {
    return this.send({ type: 'getTeamSchedule', teamId })
  }

  /** Per-player season stats for a specific team (Team > Statistics tab). */
  getTeamPlayerStats(teamId: string): Promise<WorkerResponse> {
    return this.send({ type: 'getTeamPlayerStats', teamId })
  }

  /** Full staff complement for a team (own team when teamId absent). */
  getTeamStaff(teamId?: string): Promise<WorkerResponse> {
    return teamId !== undefined
      ? this.send({ type: 'getTeamStaff', teamId })
      : this.send({ type: 'getTeamStaff' })
  }

  /** Terminates the worker; in-flight requests resolve `{ type: 'error' }`. */
  dispose(): void {
    this.worker.terminate()
    for (const [id, entry] of this.pending) {
      clearTimeout(entry.timer)
      entry.resolve({ id, type: 'error', message: 'disposed' })
    }
    this.pending.clear()
  }
}
