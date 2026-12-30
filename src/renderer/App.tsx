import { Component, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion, MotionConfig } from 'framer-motion'
import { SimClient } from '../worker/client'
import { withModSkinTones } from './lib/skinTones'
import type { CalendarView, DashboardView, PostgameReceiptView, TeamInfo, WatchedGame, WorkerResponse } from '../worker/protocol'
import { freshMail, receiptWorthAStop, shouldHoldOverlay } from '@renderer/lib/cadence'
import { liveBeatGates, routeContinue, SceneLedger, type LastRoute } from '@engine/career/beatGates'
import { syncCardCollection } from './lib/cardCollection'
import { IRONMAN_SAVE_MS, isTouched, newIronmanId, slotFor, touch } from '@renderer/lib/ironman'
import { deleteCareerSave, listCareerSaves, loadCareerOrRecover, saveCareer, saveText, type CareerSaveInfo } from '@renderer/lib/saves'
import { checkSaveMods, listMods, modsForNewCareer, readModDatabase, runningMods, readFacePoolIndex, setCareerMods, type ModListEntry } from '@renderer/lib/mods'
import { ModsScreen } from './screens/ModsScreen'
import { RosterEditorScreen } from './screens/RosterEditorScreen'
import { UniformEditorScreen } from './screens/UniformEditorScreen'
import { loadUniforms } from './lib/uniforms'
import { LeagueRulesScreen } from './screens/LeagueRulesScreen'
import { canSetGames, type CareerRules } from '@data/careerRules'
import { RosterEdit } from '@data/rosterEdit'
import type { ModDatabase } from '@data/modSchema'
import { MatchViewer } from './MatchViewer'
import { SimView } from './SimView'
import { ActionsContext, type ShellActions, type WatchMode } from './components/ActionsContext'
import { NavContext, type NavApi, type NavParams, type ScreenId } from './components/NavContext'
import { PlayerActionMenu } from './components/PlayerActionMenu'
import { LineFlagMenu } from './components/LineFlagMenu'
import { ProcessingOverlay, type ProcessingData } from './components/ProcessingOverlay'
import { resetNameIndex } from './components/Linkify'
import { UserTeamContext } from './components/UserTeamContext'
import { TopNav } from './components/TopNav'
import { LeagueTicker } from './components/LeagueTicker'
import { SideNav } from './components/SideNav'
import { RinkLines } from './components/Rinkside'
import { MentorCard } from './components/MentorCard'
import { HintLine } from './components/HintLine'
import { TeamColorsProvider } from './components/Crest'
import { FaceClubsProvider } from './components/FaceClubs'
import { SubTabBar } from './components/SubTabBar'
import { SimRunStrip, type SimRun } from './components/SimSpeed'
import { PACE_MS, readSimSpeed } from './lib/simSpeed'
import type { SimStop } from '../engine/career/simStops'
import { useGlobalTeamTheme } from './components/ThemeScope'
import { THEME_PRESETS } from './components/themes'
import { ToastStack } from './components/Toast'
import { bumpRefresh, toast, useUiStore } from './components/store'
import { Notice } from './components/ui'
import { SimContext, useClient, useScreenData } from './hooks/useSim'
import { DashboardScreen } from './screens/DashboardScreen'
import { InboxScreen } from './screens/InboxScreen'
import { PhoneScreen } from './screens/PhoneScreen'
import { MatchCenterScreen } from './screens/MatchCenterScreen'
import { PlayerProfileScreen } from './screens/PlayerProfileScreen'
import { CalendarScreen } from './screens/CalendarScreen'
import { FeedScreen } from './screens/FeedScreen'
import { DevCampScreen } from './screens/DevCampScreen'
import { TrainingCampScreen } from './screens/TrainingCampScreen'
import { LeadershipScreen } from './screens/LeadershipScreen'
import { NegotiationScreen } from './screens/NegotiationScreen'
import { FreeAgentMarketScreen } from './screens/FreeAgentMarketScreen'
import { ScheduleScreen } from './screens/ScheduleScreen'
import { TradesScreen } from './screens/TradesScreen'
import { WaiverWireScreen } from './screens/WaiverWireScreen'
import { BoardMeetingScreen } from './screens/BoardMeetingScreen'
import { StaffBriefingScreen } from './screens/StaffBriefingScreen'
import { ScoutMeetingScreen } from './screens/ScoutMeetingScreen'
import { PreDraftMeetingScreen } from './screens/PreDraftMeetingScreen'
import { CommandPalette } from './components/CommandPalette'
import { PhoneCallOverlay, resetPhoneSeen } from './components/PhoneCallOverlay'
import { PhoneTextOverlay } from './components/PhoneTextOverlay'
import { PressConference } from './components/PressConference'
import { WarRoomScreen } from './screens/WarRoomScreen'
import { DeadlineDayScreen } from './screens/DeadlineDayScreen'
import { DraftLotteryScreen } from './screens/DraftLotteryScreen'
import { CombineScreen } from './screens/CombineScreen'
import { GMCareerScreen } from './screens/GMCareerScreen'
import { MediaCircuitScreen } from './screens/MediaCircuitScreen'
import { AchievementsScreen } from './screens/AchievementsScreen'
import { useAchievementAnnouncer } from './lib/achievements'
import { useGamepadNav, useKeyboardReach } from './hooks/useGamepadNav'
import { MentorshipScreen } from './screens/MentorshipScreen'
import { HistoryScreen } from './screens/HistoryScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { TeamScreen } from './screens/TeamScreen'
import { LeagueScreen } from './screens/LeagueScreen'
import { NationScreen } from './screens/NationScreen'
import { WorldScreen } from './screens/WorldScreen'
import { BoardScreen } from './screens/BoardScreen'
import { StaffMeetingScreen } from './screens/StaffMeetingScreen'
import { JobMarketScreen } from './screens/JobMarketScreen'
import { ScoutProfileScreen } from './screens/ScoutProfileScreen'
import { StaffProfileScreen } from './screens/StaffProfileScreen'
import { DelegationScreen } from './screens/DelegationScreen'
import { StaffDealsScreen } from './screens/StaffDealsScreen'
import { DataHubScreen } from './screens/DataHubScreen'
import { advanceProfiler } from './lib/advanceProfile'
import { music } from './lib/musicPlayer'
import { TitleScreen, type ResumeInfo } from './screens/TitleScreen'
import { NewCareerScreen, randomSeed } from './screens/NewCareerScreen'
import { ClubPickerScreen, ContractStep } from './screens/ClubPickerScreen'
import { FantasyDraftScreen } from './screens/FantasyDraftScreen'
import type { FantasyDraftView, FantasySettings } from '@engine/league/fantasyDraft'
import { specOfForm, type ClubForm } from './lib/clubForm'
import { ExpansionClubScreen, ideaForm } from './screens/ExpansionClubScreen'
import { ExpansionDraftScreen } from './screens/ExpansionDraftScreen'
import { expansionResumeOf, type ExpansionDraftView } from '@engine/league/expansion'
import { dropBrokenDraft, dropKeptDraft, keepDraft, readKeptDraft, resumeOf, type KeptDraft, type KeptExpansion, type KeptFantasy } from './lib/draftKeep'
import { SaveManager, newSaveSlot } from './components/SaveManager'
import { MyReplaysHost } from './components/playback/MyReplays'
import { HighlightsHost } from './components/playback/HighlightPlayer'
import { useMyReplays } from './lib/replays'
import { ClubCrest, MenuLoading, MenuSettingsFrame } from './components/MenuKit'
import { WrappedHost } from './components/WrappedOverlay'
import { CupNightHost } from './components/CupNightHost'
import { ChoiceDialogHost, askChoice } from './components/ChoiceDialog'
import { EncyclopediaScreen } from './screens/EncyclopediaScreen'
import { useA11y } from './lib/accessibility'
import { useShortcuts } from './hooks/useShortcuts'
import { ShortcutOverlay } from './components/ShortcutOverlay'
import { setReportSource } from './lib/bugReport'
import { reportCrash, setCrashScreen } from './lib/crashReport'
import { YearbookScreen } from './screens/YearbookScreen'
import { viewerProbeEnabled } from '@render3d/viewerProbe'
import { OfficeHub } from './components/OfficeHub'
import { loadArenaArt } from '@render3d/arenaArt'
import { PackOpeningHost } from './components/cards/PackOpening'
import { CardsScreen } from './screens/CardsScreen'
import { officeArtStatus, officeUnavailableNote, loadOfficeArt, type OfficeArtStatus } from './lib/officeArt'
import { t, useLanguage } from './i18n'
import { preloadMatchModels } from '@render3d'
import { CREATED } from '@render3d/opening'
import { beginPicture, dropPicture, noteWatched } from './lib/earlyPicture'
import type { WatchMode as PlayMode } from '../render2d/playbackDirector'
import { ENGINE_SHARE, MatchLoading, openingFromContext, openingFromDashboard, type OpeningFacts } from './components/broadcast/MatchLoading'
import type { BroadcastContext } from '@engine/story/broadcastStorylines'

/** The pre-career flow (F6): title → new career → club picker → the game. */
type AppPhase = 'title' | 'setup' | 'picking' | 'settings' | 'mods' | 'editor' | 'uniforms' | 'rules' | 'fantasy' | 'found' | 'foundKit' | 'foundSign' | 'foundDraft' | 'shell'

/** The front end's loading card stays up at least this long, so a fast hop
 *  reads as a beat (the contract going through) rather than a flicker. */
const LOADING_BEAT_MS = 700
function beat(ms: number = LOADING_BEAT_MS): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}

/** Where an unnamed manual save goes when the GM presses Save without opening
 *  the manager. Named saves get their own slug (SaveManager.slugSlot). */
const SAVE_SLOT = 'slot-1'

/** Which match-night surface the GM last watched a game on. */
const LS_WATCH_MODE = 'hockeyWatchMode'
function readWatchMode(): WatchMode {
  try { return localStorage.getItem(LS_WATCH_MODE) === 'sim' ? 'sim' : 'rink' } catch { return 'rink' }
}
function writeWatchMode(v: WatchMode): void {
  try { localStorage.setItem(LS_WATCH_MODE, v) } catch { /* ignore */ }
}

/**
 * App root. Owns the single SimClient, the pre-career flow (setup → team
 * picker), and hands the picked club to the Shell, which provides navigation
 * and calendar actions to every screen.
 */
export function App(): JSX.Element {
  // the office's files (35 MB) come off the disk while the title screen is up, not after the GM opens the door
  useEffect(() => {
    const t = window.setTimeout(() => {
      void loadArenaArt().catch(() => undefined)
      void loadOfficeArt().then((a) => Promise.all([a?.lightFiles?.('day'), a?.lightFiles?.('evening')])).catch(() => undefined)
    }, 700)
    return () => clearTimeout(t)
  }, [])
  // Language is an app setting; reading it here re-renders the whole tree when
  // Settings switches it, so the change applies without a restart.
  const uiLang = useLanguage()
  // The controller (docs/STEAM-DECK.md): D-pad moves focus, A presses, B backs out, Start continues.
  useGamepadNav()
  useKeyboardReach()
  const [client, setClient] = useState<SimClient | null>(null)
  const [engine, setEngine] = useState('…')
  const [phase, setPhase] = useState<AppPhase>('title')
  // Random world by default — the seed is a knob for players who want a specific
  // world, not something they have to set.
  const [seed, setSeed] = useState(randomSeed)
  const [teams, setTeams] = useState<TeamInfo[]>([])
  const [userTeam, setUserTeam] = useState<TeamInfo | null>(null)
  // Every save on disk. The newest powers Continue on the title screen; the
  // whole list is what the load manager browses.
  const [saves, setSaves] = useState<CareerSaveInfo[]>([])
  // Until the first read is done the title must not claim there is no career.
  const [savesRead, setSavesRead] = useState(false)
  const [loadOpen, setLoadOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  // What the front end shows while a slow hop runs (world build, job, save).
  const [loading, setLoading] = useState<{ title: string; detail: string; team?: { name: string; abbr: string; colors?: { primary: number; secondary: number } } } | null>(null)
  // Mod picker state
  const [availableMods, setAvailableMods] = useState<ModListEntry[]>([])
  const [selectedModId, setSelectedModId] = useState<string>('') // '' = fictional default
  /** Where the Mods screen goes back to. */
  const [modsBack, setModsBack] = useState<'title' | 'setup'>('title')
  /** Where the roster editor goes back to. */
  const [editorBack, setEditorBack] = useState<'title' | 'setup'>('title')
  /** The league rules the next career starts with ({} = the real ones). */
  const [rules, setRules] = useState<CareerRules>({})
  /** Open the next career with a fantasy draft, on these settings (null = the clubs keep their players). */
  const [fantasy, setFantasy] = useState<FantasySettings | null>(null)
  const [draftRoom, setDraftRoom] = useState<{ team: TeamInfo; first: FantasyDraftView; opts?: { boardCanFire: boolean; ironman: boolean } } | null>(null)
  /** Start as a brand new club; its form, and its draft once the league has let it in. */
  const [expansion, setExpansion] = useState(false)
  const [clubForm, setClubForm] = useState<ClubForm | null>(null)
  const [newClub, setNewClub] = useState<{ team: TeamInfo; first: ExpansionDraftView; opts?: { boardCanFire: boolean; ironman: boolean } } | null>(null)
  const [kept, setKept] = useState<KeptDraft | null>(() => readKeptDraft())
  // First-season mentor (docs/MENTOR.md): chosen on the contract screen, default on.
  const [mentor, setMentor] = useState(true)

  // Continue opens the newest save that reads; a damaged file is left to Load, which offers the autosave (docs/STEAM-DECK.md §3).
  const newestGood = saves.find((sv) => !sv.damaged)
  const resumeInfo: ResumeInfo | null = newestGood
    ? {
        slot: newestGood.slot,
        teamName: newestGood.teamName,
        ...(newestGood.teamAbbr ? { teamAbbr: newestGood.teamAbbr } : {}),
        ...(newestGood.teamColors ? { teamColors: newestGood.teamColors } : {}),
        year: newestGood.year,
        phase: newestGood.phase,
        savedAt: newestGood.savedAt,
        ...(newestGood.gameDateISO ? { gameDateISO: newestGood.gameDateISO } : {}),
        ...(newestGood.record ? { record: newestGood.record } : {}),
        ...(newestGood.headlines ? { headlines: newestGood.headlines } : {}),
      }
    : null

  // The title theme plays on every menu before a career opens, then makes way (lib/musicPlayer.ts).
  useEffect(() => {
    music.setTitle(phase !== 'shell')
    void music.start()
  }, [phase])

  // A bookmark this version can't read goes, and the GM is told once.
  useEffect(() => { if (dropBrokenDraft()) toast(t('fd.unreadable')) }, [])

  // The crash log names the screen; inside a career the Shell does it.
  useEffect(() => { if (phase !== 'shell') setCrashScreen(phase) }, [phase])

  // New game prose (inbox, news, reports) is written in the UI language from the next line on.
  useEffect(() => {
    if (client) void client.setLanguage(uiLang)
  }, [client, uiLang])

  useEffect(() => {
    const c = new SimClient(undefined, (crash) => reportCrash('worker', crash))
    setClient(c)
    void c.version().then((res) => {
      if (res.type === 'version') setEngine(res.engine)
    })
    // The built-in portraits: the career hands them out itself from here on (nothing to send without the pack)
    void readFacePoolIndex().then((index) => { if (index) void c.setFacePool(index) })
    // Discover available mods (non-blocking; silently empty on browser/no-mod)
    void listMods().then((mods) => setAvailableMods(mods))
    void loadUniforms()
    // Read the saves so the title screen can offer Continue (a dev reload or a
    // restart drops you back into your game, not a blank new one) and so Load
    // has a list to show.
    void listCareerSaves()
      .then((slots) => setSaves([...slots].sort((a, b) => b.mtimeMs - a.mtimeMs)))
      .catch(() => { /* no bridge / no saves — just show the new-career flow */ })
      .finally(() => setSavesRead(true))
    return () => {
      c.dispose()
      setClient(null)
    }
  }, [])

  /** The Mods screen changed what runs: re-read the database list, drop a pick that is gone. */
  const refreshMods = (): void => {
    void loadUniforms()
    void listMods().then((mods) => {
      setAvailableMods(mods)
      setSelectedModId((id) => (id && !mods.some((m) => m.id === id) ? '' : id))
    })
  }

  /** Build the league the career starts from and hand back its clubs; null when it could not be (the reason is said). */
  const buildLeague = async (modId: string, seed: number): Promise<TeamInfo[] | null> => {
    if (!client || busy) return null
    setBusy(true)
    setLoading(modId
      ? { title: t('loading.modTitle'), detail: t('loading.modDetail') }
      : { title: t('loading.buildTitle'), detail: t('loading.buildDetail') })
    // The career remembers its mods (database + faces/kits running now); every save carries the list.
    setCareerMods(modsForNewCareer(await runningMods(), modId))
    let res
    if (modId) {
      // Load the real-roster mod database then send it to the worker.
      const modData = await readModDatabase(modId)
      if (!modData) {
        toast(`Failed to load mod "${modId}"`, 'error')
        setBusy(false)
        setLoading(null)
        return null
      }
      // An edited league can be saved half-finished. It is refused here, with a count, not halfway into a season.
      if (availableMods.find((m) => m.id === modId)?.edited) {
        let bad = 1
        try { bad = new RosterEdit(modData as ModDatabase).issues().filter((i) => i.level === 'error').length } catch { /* unreadable counts as one */ }
        if (bad > 0) {
          toast(t('setup.broken', { count: bad }), 'error')
          setBusy(false)
          setLoading(null)
          return null
        }
      }
      ;[res] = await Promise.all([client.newLeagueFromMod(modData, seed), beat()])
    } else {
      ;[res] = await Promise.all([client.newLeague(seed), beat()])
    }
    setBusy(false)
    setLoading(null)
    if (res.type === 'error') toast(res.message, 'error')
    return res.type === 'teamList' ? [...res.teams].sort((a, b) => b.strength - a.strength) : null
  }

  const createLeague = async (): Promise<void> => {
    const list = await buildLeague(selectedModId, seed)
    if (list) {
      let clubs = list
      if ((rules.games !== undefined || rules.tiers !== undefined) && !canSetGames(list)) {
        toast(t('setup.gamesDropped'))
        setRules(({ games: _games, tiers: _tiers, ...rest }) => rest)
      } else if (rules.tiers !== undefined && !fantasy && client) {
        // The picker shows who starts in which division; after a fantasy draft that is not known yet.
        const res = await client.previewRules(rules)
        if (res.type === 'teamList') clubs = [...res.teams].sort((a, b) => b.strength - a.strength)
      }
      setTeams(clubs)
      if (expansion) setClubForm((f) => f ?? ideaForm(clubs))
      setPhase(expansion ? 'found' : 'picking')
    }
  }

  /** The league takes the new club in, and the others hand in their protected lists. */
  const foundClub = async (): Promise<void> => {
    if (!client || busy || !clubForm) return
    const spec = specOfForm(clubForm)
    if (!(await mayReplaceKept())) return
    setBusy(true)
    setLoading({ title: t('xc.loading'), detail: t('xc.loadingDetail'), team: { name: `${spec.city} ${spec.nickname}`, abbr: spec.abbreviation, colors: spec.colors } })
    const [res] = await Promise.all([client.expansionStart(spec, rules), beat()])
    setBusy(false)
    setLoading(null)
    if (res.type === 'expansionDraft' && res.club) {
      setNewClub({ team: res.club, first: res.draft })
      setPhase('foundSign')
    } else if (res.type === 'error') toast(res.message, 'error')
  }

  /** One draft is kept at a time: a new one asks before it takes the place of another league's. */
  const mayReplaceKept = async (): Promise<boolean> => !kept || (kept.kind === 'expansion' && expansion && kept.seed === seed && kept.modId === selectedModId && kept.resume.picks.length === 0 && kept.resume.offers.length === 0)
    || askChoice({ title: t('fd.replaceTitle'), body: t('fd.replaceBody', { team: kept.team.name }), confirmLabel: t('fd.replace'), cancelLabel: t('common.back') })
  /** The draft can't be taken up again: say so, and let the GM drop it. */
  const lostDraft = async (): Promise<void> => {
    if (await askChoice({ title: t('fd.lostTitle'), body: t('fd.lostBody'), confirmLabel: t('fd.lostDrop'), cancelLabel: t('fd.lostKeep') })) { dropKeptDraft(); setKept(null) }
  }

  /** Take up the draft that was left: the same league from the same seed, played back to the same pick. */
  const resumeDraft = async (d: KeptDraft): Promise<void> => {
    if (!client || busy) return
    if (d.kind === 'expansion') return resumeExpansion(d)
    const list = await buildLeague(d.modId, d.seed)
    const team = list?.find((x) => x.teamId === d.team.teamId)
    if (!list || !team) return
    setBusy(true)
    setLoading({ title: t('fd.loading'), detail: t('fd.loadingDetail'), team: { name: team.name, abbr: team.abbreviation, colors: team.colors } })
    const [res] = await Promise.all([client.fantasyStart(d.team.teamId, d.settings, d.rules, d.resume), beat()])
    setBusy(false)
    setLoading(null)
    if (res.type !== 'fantasyDraft') {
      if (res.type === 'error') await lostDraft()
      return
    }
    setSeed(d.seed)
    setSelectedModId(d.modId)
    setRules(d.rules)
    setFantasy(d.settings)
    setMentor(d.mentor)
    setTeams(list)
    setDraftRoom({ team, first: res.draft, ...(d.opts ? { opts: d.opts } : {}) })
    setPhase('fantasy')
  }
  const keepStep = (v: FantasyDraftView): void => {
    if (!draftRoom || !fantasy || (v.picks.length === 0 && v.queue.length === 0)) return
    const { team, first, opts } = draftRoom
    const d: KeptFantasy = { v: 1, seed, modId: selectedModId, team: { teamId: team.teamId, name: team.name, abbreviation: team.abbreviation, colors: team.colors }, settings: v.settings, rules, ...(opts ? { opts } : {}), mentor, resume: resumeOf(v, first.pool ?? '') }
    keepDraft(d)
    setKept(d)
  }

  /** The new club's draft again: the same league lets the same club in, and what the GM did is done again. */
  const resumeExpansion = async (d: KeptExpansion): Promise<void> => {
    if (!client) return
    const list = await buildLeague(d.modId, d.seed)
    if (!list) return lostDraft()
    const spec = specOfForm(d.form)
    setBusy(true)
    setLoading({ title: t('xc.loading'), detail: t('xc.loadingDetail'), team: { name: `${spec.city} ${spec.nickname}`, abbr: spec.abbreviation, colors: spec.colors } })
    const [res] = await Promise.all([client.expansionStart(spec, d.rules, d.resume), beat()])
    setBusy(false)
    setLoading(null)
    if (res.type !== 'expansionDraft' || !res.club) return lostDraft()
    setSeed(d.seed)
    setSelectedModId(d.modId)
    setRules(d.rules)
    setFantasy(null)
    setExpansion(true)
    setMentor(d.mentor)
    setTeams(list)
    setClubForm(d.form)
    setNewClub({ team: res.club, first: res.draft, ...(d.opts ? { opts: d.opts } : {}) })
    setPhase('foundDraft')
  }
  /** Bookmark the new club's draft: from its first moment, since the club itself is work worth keeping. */
  const keepExpansion = (v: ExpansionDraftView, club = newClub): void => {
    if (!club || !clubForm) return
    const { team, first, opts } = club
    const d: KeptExpansion = {
      v: 1, kind: 'expansion', seed, modId: selectedModId, team: { teamId: team.teamId, name: team.name, abbreviation: team.abbreviation, colors: team.colors }, form: clubForm, rules,
      ...(opts ? { opts } : {}), mentor, clubs: first.lists?.length ?? 0, resume: expansionResumeOf(v, first.boardKey ?? ''),
    }
    keepDraft(d)
    setKept(d)
  }

  /** Open a save from disk — Continue on the title screen, or any row in the
   *  load manager. Restores the worker and drops straight into the shell. */
  const openSave = async (slot: string, fallbackName: string): Promise<void> => {
    if (!client || busy) return
    setBusy(true)
    const info = saves.find((sv) => sv.slot === slot)
    setLoading({
      title: t('loading.backTo', { team: info?.teamName ?? fallbackName }),
      detail: t('loading.openDetail'),
      ...(info ? { team: { name: info.teamName, abbr: info.teamAbbr ?? '', ...(info.teamColors ? { colors: info.teamColors } : {}) } } : {}),
    })
    try {
      // A damaged file offers the newest autosave that opens (docs/STEAM-DECK.md §3).
      const [opened] = await Promise.all([loadCareerOrRecover(slot, info?.saveName ?? fallbackName, () => setLoading(null)), beat(450)])
      if (!opened) return
      const { snapshot } = opened
      // Made with other mods than the ones running? Say so before loading (docs/WORKSHOP.md).
      if (!(await checkSaveMods(snapshot.mods, () => setLoading(null)))) return
      const res = await client.importSave(snapshot)
      if (res.type === 'error') { toast(`Load failed: ${res.message}`, 'error'); return }
      if (opened.recoveredWhen) toast(t('saves.recovered', { when: opened.recoveredWhen }), 'success')
      void syncCardCollection(client)
      setUserTeam(await clubInCareer(client, fallbackName))
      // Call ids are per-career counters that restart at zero, so a seen-set
      // left over from the last career would swallow this one's phone calls.
      resetPhoneSeen()
      setLoadOpen(false)
      setPhase('shell')
    } catch (err) {
      toast(`Load failed: ${err instanceof Error ? err.message : String(err)}`, 'error')
    } finally {
      setBusy(false)
      setLoading(null)
    }
  }

  const pickTeam = async (team: TeamInfo, opts?: { boardCanFire: boolean; ironman: boolean }, drafted: boolean | 'expansion' = false): Promise<void> => {
    if (!client || busy) return
    if (fantasy && !drafted && !(await mayReplaceKept())) return
    setBusy(true)
    if (fantasy && !drafted) {
      setLoading({ title: t('fd.loading'), detail: t('fd.loadingDetail'), team: { name: team.name, abbr: team.abbreviation, colors: team.colors } })
      const [res] = await Promise.all([client.fantasyStart(team.teamId, fantasy, rules), beat()])
      setBusy(false)
      setLoading(null)
      if (res.type === 'fantasyDraft') {
        setDraftRoom({ team, first: res.draft, ...(opts ? { opts } : {}) })
        setPhase('fantasy')
      } else if (res.type === 'error') toast(res.message, 'error')
      return
    }
    setLoading({
      title: t('loading.welcome', { team: team.name }),
      detail: t('loading.welcomeDetail'),
      team: { name: team.name, abbr: team.abbreviation, colors: team.colors },
    })
    const [res] = await Promise.all([client.startCareer(team.teamId, 'offseason', { mentor, ...(drafted === 'expansion' ? { expansion: true } : drafted ? { fantasy: true } : {}), ...(opts?.boardCanFire === false ? { boardCanFire: false } : {}), ...(opts?.ironman ? { ironmanId: newIronmanId() } : {}), ...(Object.keys(rules).length > 0 ? { rules } : {}) }), beat()])
    setBusy(false)
    setLoading(null)
    if (res.type === 'error') {
      toast(res.message, 'error')
      return
    }
    // Call ids are per-career counters that restart at zero, so a seen-set left
    // over from the last career would silently swallow this one's phone calls.
    resetPhoneSeen()
    if (drafted) { dropKeptDraft(); setKept(null) }
    setUserTeam(team)
    setPhase('shell')
  }

  return (
    <>
      {client && (
        <SimContext.Provider value={client}>
          {phase === 'title' && (
            <TitleScreen
              resume={resumeInfo}
              openDraft={kept ? { team: kept.team.name, sub: kept.kind === 'expansion'
                ? t('title.expansionSub', { team: kept.team.name, made: kept.resume.picks.length, clubs: kept.clubs })
                : t('title.draftSub', { team: kept.team.name, made: kept.resume.mine.length, rounds: kept.settings.rounds }), onResume: () => void resumeDraft(kept) } : null}
              saveCount={saves.length}
              savesLoading={!savesRead}
              busy={busy}
              engineVersion={engine}
              onContinue={() => resumeInfo && void openSave(resumeInfo.slot, resumeInfo.teamName)}
              onNewCareer={() => setPhase('setup')}
              onLoad={() => setLoadOpen(true)}
              onReplays={useMyReplays.getState().show}
              onSettings={() => setPhase('settings')}
              onMods={() => { setModsBack('title'); setPhase('mods') }}
              onEditor={() => { setEditorBack('title'); setPhase('editor') }}
              onQuit={() => window.close()}
            />
          )}
          {phase === 'settings' && (
            <MenuSettingsFrame onBack={() => setPhase('title')}>
              <SettingsScreen layout="tabs" />
            </MenuSettingsFrame>
          )}
          {phase === 'setup' && (
            <NewCareerScreen
              seed={seed}
              setSeed={setSeed}
              busy={busy}
              availableMods={availableMods}
              selectedModId={selectedModId}
              setSelectedModId={setSelectedModId}
              onCreate={() => void createLeague()}
              onBack={() => setPhase('title')}
              onManageMods={() => { setModsBack('setup'); setPhase('mods') }}
              onEditRosters={() => { setEditorBack('setup'); setPhase('editor') }}
              rules={rules}
              onRules={() => setPhase('rules')}
              fantasy={fantasy !== null}
              expansion={expansion}
            />
          )}
          {phase === 'fantasy' && draftRoom && (
            <FantasyDraftScreen
              client={client}
              team={draftRoom.team}
              first={draftRoom.first}
              busy={busy}
              onDone={() => void pickTeam(draftRoom.team, draftRoom.opts, true)}
              onStep={keepStep}
              onBack={(left) => { setDraftRoom(null); if (left) toast(t('fd.kept')); setPhase(left ? 'title' : 'picking') }}
            />
          )}
          {phase === 'found' && clubForm && (
            <ExpansionClubScreen
              form={clubForm}
              setForm={setClubForm}
              teams={teams}
              busy={busy}
              onKit={() => setPhase('foundKit')}
              onNext={() => void foundClub()}
              onBack={() => setPhase('setup')}
            />
          )}
          {phase === 'foundKit' && clubForm && (() => {
            const s = specOfForm(clubForm)
            const name = `${s.city} ${s.nickname}`
            return <UniformEditorScreen clubs={[{ name, abbr: s.abbreviation, colors: s.colors, identity: s.identity }]} start={name} backLabel={t('xc.make')} onBack={() => setPhase('found')} />
          })()}
          {phase === 'foundSign' && newClub && (
            <ContractStep
              club={newClub.team} rank={1} total={teams.length + 1} busy={busy} fantasy={false} newClub starts={selectedModId ? undefined : t('xc.startsLottery')} divisions={false} place={undefined}
              mentor={mentor} setMentor={setMentor}
              onSign={(boardCanFire, ironman) => {
                const signed = { ...newClub, opts: { boardCanFire, ironman } }
                setNewClub(signed)
                keepExpansion(signed.first, signed)
                setPhase('foundDraft')
              }}
              onBack={() => setPhase('found')}
            />
          )}
          {phase === 'foundDraft' && newClub && (
            <ExpansionDraftScreen
              client={client} team={newClub.team} first={newClub.first} clubs={teams} busy={busy}
              onDone={() => void pickTeam(newClub.team, newClub.opts, 'expansion')}
              onStep={keepExpansion}
              onBack={(left) => { if (left) toast(t('fd.kept')); setPhase(left ? 'title' : 'found') }}
            />
          )}
          {phase === 'rules' && (
            <LeagueRulesScreen
              rules={rules}
              setRules={(r) => { setRules(r); if (r.tiers !== undefined) setExpansion(false) }}
              fantasy={fantasy}
              setFantasy={(f) => { setFantasy(f); if (f) setExpansion(false) }}
              expansion={expansion}
              setExpansion={(on) => {
                setExpansion(on)
                // A league of 33 has no two halves of sixteen, and one draft builds a club.
                if (on) { setFantasy(null); setRules(({ tiers: _tiers, ...rest }) => rest) }
              }}
              canSetGames={!selectedModId || availableMods.find((m) => m.id === selectedModId)?.teamCount === 32}
              onBack={() => setPhase('setup')}
            />
          )}
          {phase === 'editor' && (
            <RosterEditorScreen
              client={client}
              mods={availableMods}
              backLabel={editorBack === 'setup' ? t('common.back') : t('common.mainMenu')}
              onBack={() => setPhase(editorBack)}
              onChanged={refreshMods}
              onPlay={(id) => { void listMods().then((mods) => { setAvailableMods(mods); setSelectedModId(id); setPhase('setup') }) }}
            />
          )}
          {phase === 'mods' && (
            <ModsScreen
              onBack={() => setPhase(modsBack)}
              backLabel={modsBack === 'setup' ? t('common.back') : t('common.mainMenu')}
              onChanged={refreshMods}
              onUniforms={() => setPhase('uniforms')}
            />
          )}
          {phase === 'uniforms' && <UniformEditorScreen backLabel={t('mods.title')} onBack={() => setPhase('mods')} />}
          {phase !== 'shell' && <ChoiceDialogHost />}
          {phase === 'picking' && (
            <ClubPickerScreen
              teams={teams}
              busy={busy}
              mentor={mentor}
              setMentor={setMentor}
              fantasy={fantasy !== null}
              divisions={rules.tiers !== undefined}
              onPick={(t, o) => void pickTeam(t, o)}
              onBack={() => setPhase('setup')}
            />
          )}
          {loadOpen && phase !== 'shell' && (
            <SaveManager
              mode="load"
              busy={busy}
              onLoad={(slot, label) => void openSave(slot, label)}
              onClose={() => setLoadOpen(false)}
            />
          )}
          {loading && phase !== 'shell' && (
            <MenuLoading
              title={loading.title}
              detail={loading.detail}
              {...(loading.team && loading.team.abbr
                ? { crest: <ClubCrest name={loading.team.name} abbr={loading.team.abbr} {...(loading.team.colors ? { colors: loading.team.colors } : {})} size={84} /> }
                : {})}
            />
          )}
          {phase === 'shell' && userTeam && <Shell team={userTeam} engineVersion={engine} onClub={setUserTeam} />}
          {phase === 'shell' && <HighlightsHost />}
        </SimContext.Provider>
      )}
      <MyReplaysHost />
      <ToastStack />
    </>
  )
}

/* ────────────────────────── shell ────────────────────────── */

/** The club the loaded career is run from, as the shell needs it. */
async function clubInCareer(client: SimClient, fallbackName: string): Promise<TeamInfo> {
  const res = await client.getDashboard()
  const ut = res.type === 'dashboard' ? res.dashboard.userTeam : null
  return {
    teamId: ut?.teamId ?? '',
    name: ut?.name ?? fallbackName,
    abbreviation: ut?.abbreviation ?? '',
    city: '', conference: '', division: '',
    strength: 0, colors: { primary: 0, secondary: 0 },
  }
}

/** Nights one press may roll through in the playoffs: more than the longest wait between two rounds, so it always ends on something to see. */
const PLAYOFF_ROLL = 20

function Shell(props: { team: TeamInfo; engineVersion: string; onClub: (team: TeamInfo) => void }): JSX.Element {
  const a11yMotion = useA11y().reducedMotion
  const client = useClient()
  const teamTheme = useGlobalTeamTheme(props.team.teamId)
  const themeMode = useUiStore((s) => s.themeMode)
  const baseTheme = themeMode === 'team' ? teamTheme : THEME_PRESETS[themeMode]
  // The hero CTA (Continue) is ALWAYS the club's colour, whatever UI theme is
  // selected, so it reads as "your team". Falls back to the active accent.
  const tt = teamTheme as Record<string, string> | undefined
  const appTheme = {
    ...(baseTheme ?? {}),
    ...(tt?.['--accent-rgb'] ? { '--hero-rgb': tt['--accent-rgb'] } : {}),
    ...(tt?.['--accent-ink'] ? { '--hero-ink': tt['--accent-ink'] } : {}),
  } as typeof baseTheme
  const [nav, setNav] = useState<{ screen: ScreenId; params: NavParams }>({
    screen: 'dashboard',
    params: {},
  })
  const [history, setHistory] = useState<Array<{ screen: ScreenId; params: NavParams }>>([])

  const navigate = useCallback(
    (screen: ScreenId, params?: NavParams) => {
      const nextParams = params ?? {}
      setNav((prev) => {
        // Skip pushing if the destination is identical to current entry.
        const sameScreen = prev.screen === screen
        const prevParamsStr = JSON.stringify(prev.params)
        const nextParamsStr = JSON.stringify(nextParams)
        const sameParams = prevParamsStr === nextParamsStr
        if (!sameScreen || !sameParams) {
          setHistory((h) => {
            const capped = h.length >= 50 ? h.slice(h.length - 49) : h
            return [...capped, prev]
          })
        }
        return { screen, params: nextParams }
      })
    },
    []
  )

  const goBack = useCallback(() => {
    setHistory((h) => {
      if (h.length === 0) return h
      const prev = h[h.length - 1]!
      setNav(prev)
      return h.slice(0, h.length - 1)
    })
  }, [])

  const canGoBack = history.length > 0

  const navApi = useMemo<NavApi>(
    () => ({ screen: nav.screen, params: nav.params, navigate, goBack, canGoBack }),
    [nav, navigate, goBack, canGoBack]
  )

  const [watched, setWatched] = useState<WatchedGame | null>(null)
  const dashboardRef = useRef<DashboardView | null>(null)
  /** The game on its way to the screen: what the loading screen says, and how far the engine is. */
  const [opening, setOpening] = useState<{ facts: OpeningFacts; share: number; context?: BroadcastContext; picture?: number; onIce?: boolean; mode?: PlayMode } | null>(null)
  // Achievements: toast new unlocks after anything moves the career, and keep the install's record current. Not while a game
  // is opened or watched: it is already decided, and the toast would give the result away.
  useAchievementAnnouncer(client, !!watched || !!opening)
  /** Where closing the match viewer lands (null = the dashboard). */
  const viewerReturnRef = useRef<'worldInternational' | null>(null)
  // The soundtrack plays between games; a watched game has its own sound and holds it.
  useEffect(() => { void music.start() }, [])
  useEffect(() => {
    music.hold('match', !!watched)
    return () => music.hold('match', false)
  }, [watched])
  // Which match-night surface the watched game opens on. Both read the same
  // GameEvent stream: 'rink' = the 2D/3D viewer, 'sim' = the live gamecast
  // (play-by-play + a box score filling in). The choice sticks between games.
  const [watchMode, setWatchMode] = useState<WatchMode>(readWatchMode)
  const watchModeRef = useRef(watchMode)
  watchModeRef.current = watchMode
  // Where the Sim view had got to when the GM switched to the ice: the ice
  // picks the SAME game up at that moment instead of restarting at 20:00.
  const [iceStart, setIceStart] = useState<{ game: WatchedGame; absT: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  // FM-style processing overlay: non-null while a normal day-advance is showing
  // its "what just happened" card (incoming mail + trending story + calendar).
  const [processing, setProcessing] = useState<ProcessingData | null>(null)
  /** A run of simmed days (+7d, To game): the strip that shows it, and the GM's Stop. */
  const [simRun, setSimRun] = useState<SimRun | null>(null)
  const simHaltRef = useRef<(() => void) | null>(null)
  const simHalt = useCallback((): void => { simHaltRef.current?.() }, [])
  const simRunClose = useCallback((): void => setSimRun(null), [])
  /** Loop audit F4: one modal layer at a time. A phone call and a presser wait
   *  behind an open scene room, the processing overlay, and each other. */
  /** Who owns the one interrupt layer right now — first come, first served.
   *  Two flags that held each other ("phone holds if presser live, presser holds
   *  if phone live") let a call and a presser arriving on the same Continue both
   *  open on top of each other, then flicker each other away (QA). The owner
   *  keeps the layer until it closes; the other waits its turn. */
  const [interruptOwner, setInterruptOwner] = useState<'phone' | 'presser' | null>(null)
  const setPhoneLive = useCallback((live: boolean) => {
    setInterruptOwner((o) => (live ? (o ?? 'phone') : o === 'phone' ? null : o))
  }, [])
  const setPresserLive = useCallback((live: boolean) => {
    setInterruptOwner((o) => (live ? (o ?? 'presser') : o === 'presser' ? null : o))
  }, [])
  /** A text thread is open on the phone: nobody rings over it. */
  const [textsLive, setTextsLive] = useState(false)
  /** Season Wrapped or Cup night has the whole screen: calls and pressers wait until it closes. */
  const [wrappedLive, setWrappedLive] = useState(false)
  const [cupNightLive, setCupNightLive] = useState(false)
  // F6: the save/load manager, opened from the topbar's Save/Load buttons.
  const [savesOpen, setSavesOpen] = useState(false)
  /* The Office (docs/THE-OFFICE.md): a loaded career opens at the desk; the office is one click
   * away. `officeMounted` keeps the room warm for three minutes after it is closed (no reload on a quick
   * return); `officePhone` releases the call overlay when the GM picks up in the office. */
  const [officeStatus, setOfficeStatus] = useState<OfficeArtStatus | null>(null)
  const [officeOpen, setOfficeOpen] = useState(false)
  // Set while drawing, not after: a screen that fails to draw at all is still the one the crash log names.
  setCrashScreen(watched ? 'match' : officeOpen ? 'office' : nav.screen)
  const [officeMounted, setOfficeMounted] = useState(false)
  const [officePhone, setOfficePhone] = useState(false)
  /** Memory enough to keep the room standing between visits, and to make it before the first (not on a Deck). */
  const [roomy] = useState(() => ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) >= 8 && !(window as unknown as { hockey?: { deck?: () => boolean } }).hockey?.deck?.())
  const quiet = !watched && !opening && !processing && !busy && !simRun?.running
  const officeTimer = useRef<number | null>(null)
  useEffect(() => { void officeArtStatus().then(setOfficeStatus) }, [])
  const openOffice = useCallback((): void => {
    void officeArtStatus().then((st) => {
      setOfficeStatus(st)
      const note = officeUnavailableNote(st)
      if (note) { toast(note, 'info'); return }
      if (officeTimer.current !== null) { clearTimeout(officeTimer.current); officeTimer.current = null }
      setOfficeMounted(true)
      setOfficeOpen(true)
    })
  }, [])
  const closeOffice = useCallback((): void => {
    setOfficeOpen(false)
    setOfficePhone(false)
    if (officeTimer.current !== null) clearTimeout(officeTimer.current)
    if (!roomy) officeTimer.current = window.setTimeout(() => { officeTimer.current = null; setOfficeMounted(false) }, 180_000)
  }, [roomy])
  // a game takes the graphics card for itself: the closed room is let go at once
  useEffect(() => { if ((watched || opening) && !officeOpen) setOfficeMounted(false) }, [watched, opening, officeOpen])

  // The shell-level dashboard fetch feeds the top nav; it refetches on every
  // refresh bump like any screen. Errors here are non-fatal.
  const { data: dashboard } = useScreenData<DashboardView>(
    () => client.getDashboard(),
    (r) => (r.type === 'dashboard' ? r.dashboard : null)
  )
  const officeInReach = officeStatus === 'ready' && !!dashboard
  // and the room itself is made while the GM reads: hidden, a step at a time, whenever the game has nothing to do
  const officeWarms = officeInReach && roomy && quiet && !officeMounted
  useEffect(() => {
    if (!officeWarms) return
    const t = window.setTimeout(() => setOfficeMounted(true), 800)
    return () => clearTimeout(t)
  }, [officeWarms])
  dashboardRef.current = dashboard ?? null

  // Press conferences (docs/MEDIA-BEAT.md): the modal polls the engine itself;
  // Staff > Delegation turns it off, and an unanswered presser lapses quietly.

  // Autosave: after world-mutating calls, snapshot to the 'autosave' slot at
  // most once every ~12s. Silent and fire-and-forget — so a code reload (dev) or
  // a crash restores you to seconds ago, not the setup screen. The boot flow
  // auto-resumes this slot; Load also picks the newest slot by mtime.
  const lastAutosaveRef = useRef(0)
  // An Ironman career has only this save, so its last change is always written too: a second write follows a few
  // seconds later, and closing the window waits for one (lib/ironman.ts).
  const ironman = dashboard?.ironman === true
  const ironmanName = dashboard ? `${dashboard.userTeam.name} ${dashboard.year}` : props.team.name
  const ironmanRef = useRef({ on: ironman, name: ironmanName })
  ironmanRef.current = { on: ironman, name: ironmanName }
  const autosaveNow = useCallback(async (): Promise<void> => {
    lastAutosaveRef.current = Date.now()
    const res = await client.exportSave(ironmanRef.current.on ? ironmanRef.current.name : 'Autosave')
    if (res.type === 'save') await saveCareer('autosave', res.snapshot)
    await syncCardCollection(client)
  }, [client])
  const laterRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const maybeAutosave = useCallback((): void => {
    const gap = ironmanRef.current.on ? IRONMAN_SAVE_MS : 12 * 1000
    const wait = gap - (Date.now() - lastAutosaveRef.current)
    // autosave is best-effort; the manual Save button reports real errors
    if (wait <= 0) { void autosaveNow().catch(() => undefined); return }
    if (!ironmanRef.current.on || laterRef.current) return
    laterRef.current = setTimeout(() => {
      laterRef.current = null
      if (ironmanRef.current.on) void autosaveNow().catch(() => undefined)
    }, wait)
  }, [autosaveNow])
  useEffect(() => {
    if (!ironman) return
    let closing = false
    const onTouch = (): void => touch()
    const onClose = (e: BeforeUnloadEvent): void => {
      if (closing || !isTouched()) return
      e.preventDefault()
      e.returnValue = ''
      closing = true
      // Never trap him in the game: whatever happens to the write, the window closes.
      void Promise.race([autosaveNow().catch(() => undefined), new Promise((r) => setTimeout(r, 15_000))]).then(() => window.close())
    }
    window.addEventListener('pointerdown', onTouch, true)
    window.addEventListener('keydown', onTouch, true)
    window.addEventListener('beforeunload', onClose)
    // The first save of a new career: there is no other.
    void autosaveNow().catch(() => undefined)
    return () => {
      window.removeEventListener('pointerdown', onTouch, true)
      window.removeEventListener('keydown', onTouch, true)
      window.removeEventListener('beforeunload', onClose)
      if (laterRef.current) { clearTimeout(laterRef.current); laterRef.current = null }
    }
  }, [ironman, autosaveNow])

  /** Serialize world-mutating calls; toast errors; bump the refresh bus. */
  const run = useCallback(
    async (fn: () => Promise<WorkerResponse>): Promise<WorkerResponse | null> => {
      if (busyRef.current) return null
      busyRef.current = true
      setBusy(true)
      try {
        const res = await fn()
        if (res.type === 'error') {
          toast(res.message, 'error')
          return null
        }
        bumpRefresh()
        maybeAutosave()
        return res
      } finally {
        busyRef.current = false
        setBusy(false)
      }
    },
    [maybeAutosave]
  )

  /** B6.1: which match day the pregame frame was already shown for — the next
   *  Continue on that day plays the game instead of re-showing the frame. */
  const pregameShownRef = useRef<string | null>(null)
  /** Loop audit F3: the scene rooms the GM has been shown — a live gate he has
   *  never seen opens itself instead of being delegated behind his back. */
  const sceneLedgerRef = useRef(new SceneLedger())
  /** One Continue at a time: the press re-reads the engine before it routes. */
  const continuingRef = useRef(false)
  const navScreenRef = useRef<ScreenId>(nav.screen)
  navScreenRef.current = nav.screen
  /** The beat screen the previous Continue press routed to, and the label it
   *  routed for. If the GM is still not there on the next press, the screen
   *  bounced him and the gate is spent instead (see engine/career/beatGates.ts). */
  const lastGateRouteRef = useRef<LastRoute | null>(null)

  /** FM-style day-advance: pop the processing overlay, tick the sim, then fill it
   *  with the mail that streamed in, a trending headline, and the month calendar.
   *  Leaves the GM on whatever screen they were reading. A day with a user game
   *  gets the match-day frame first (B6.1) and postgame receipts after (B6.2). */
  /** PHASE 0: consecutive quiet days rolled through on ONE Continue press. */
  const rollRef = useRef(0)
  /** The wait before the next rolled day (Sim speed). Any new action cuts it short. */
  const rollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** PHASE 0: a routine result that did not hold its own stop — shown on the
   *  next match-day frame instead ("Last game: …"). */
  const lastReceiptRef = useRef<PostgameReceiptView | null>(null)
  const advanceRef = useRef<((opts?: { inRoom?: boolean; before?: DashboardView | null }) => void) | null>(null)
  /** The last calendar the overlay was given. The overlay used to open on a
   *  BARE month grid while the day processed (the calendar was only fetched
   *  after the sim) — the "empty calendar when it loads" the owner saw. */
  const lastCalendarRef = useRef<CalendarView | null>(null)
  /** `inRoom`: the press was made standing in a live scene's room — it spends
   *  that beat in place (no processing overlay, the room IS the stop), but a
   *  match day still gets its frame and its result (loop audit F1: ten games a
   *  season used to be simmed blind from the Trade Centre). `before` is the
   *  gate state the press was decided on. */
  const advanceWithOverlay = useCallback((opts?: { inRoom?: boolean; before?: DashboardView | null }): void => {
    const inRoom = opts?.inRoom === true
    void (async () => {
      // B5: "the postgame screen is slow to load". Where the time actually goes
      // is not obvious from the outside — the sim itself, the four view fetches
      // after it, or the render — so the advance is instrumented rather than
      // guessed at. Off unless asked for:
      //   localStorage.setItem('hockey.perf.advance', 'true')
      const perf = advanceProfiler()
      // B6.1: when the NEXT day to sim has a user game, stop on the match-day
      // frame first — opponent, storyline, keys, lines. One stop per game day:
      // the following Continue (same day) rolls into the sim.
      try {
        const pv = await client.getMatchDayPreview()
        perf.mark('matchDayPreview')
        // Keyed on the game's own date, not a bare day number: day numbers
        // repeat every season, and a frame shown for another date must never
        // suppress this one.
        const frameKey = pv.type === 'matchDayPreview' && pv.preview ? `${pv.preview.date}|${pv.preview.playoff ? 'po' : 'rs'}|${pv.preview.opponentTeamId}` : null
        if (pv.type === 'matchDayPreview' && pv.preview && frameKey && pregameShownRef.current !== frameKey) {
          pregameShownRef.current = frameKey
          const lastReceipt = lastReceiptRef.current
          lastReceiptRef.current = null
          setProcessing({
            phase: 'pregame',
            pregame: pv.preview,
            ...(lastReceipt ? { lastReceipt } : {}),
            nextGame: dashboard?.nextGame ?? null,
            incoming: [],
            ...(dashboard?.date ? { dateISO: dashboard.date } : {}),
          })
          return
        }
      } catch { /* preview unavailable — fall through to the plain advance */ }

      // Snapshot the inbox so we can diff for what arrives on this advance.
      let beforeIds = new Set<string>()
      try {
        const [bi, bc] = await Promise.all([
          client.getInbox(),
          lastCalendarRef.current ? Promise.resolve(null) : client.getCalendar().catch(() => null),
        ])
        if (bi.type === 'inbox') beforeIds = new Set(bi.inbox.items.map((i) => i.id))
        if (bc && bc.type === 'calendar') lastCalendarRef.current = bc.calendar
      } catch { /* non-fatal — worst case every item reads as "new" */ }
      perf.mark('inboxBefore')

      if (!inRoom) setProcessing({
        phase: 'running', nextGame: dashboard?.nextGame ?? null, incoming: [],
        ...(lastCalendarRef.current ? { calendar: lastCalendarRef.current } : {}),
        ...(dashboard?.date ? { dateISO: dashboard.date } : {}),
      })
      const res = await run(() => client.continueGame())
      perf.mark('continueGame')
      if (res === null) { setProcessing(null); return } // errored (toasted) or busy

      const [inboxR, dashR, calR, recR] = await Promise.all([
        client.getInbox().catch(() => null),
        client.getDashboard().catch(() => null),
        client.getCalendar().catch(() => null),
        client.getPostgameReceipt().catch(() => null),
      ])
      perf.mark('views')
      const inbox = inboxR && inboxR.type === 'inbox' ? inboxR.inbox : null
      const dash = dashR && dashR.type === 'dashboard' ? dashR.dashboard : null
      const cal = calR && calR.type === 'calendar' ? calR.calendar : lastCalendarRef.current
      if (cal) lastCalendarRef.current = cal
      // B6.2: receipts are only presented for the game THIS advance played.
      const receiptRaw = recR && recR.type === 'postgameReceipt' ? recR.receipt : null
      const receipt = receiptRaw && dash && receiptRaw.day === dash.day ? receiptRaw : null
      if (receipt) pregameShownRef.current = null
      const incoming = freshMail(inbox?.items ?? [], beforeIds)
      // PHASE 0: a real moment that ARRIVED on this advance (deadline day, a
      // convened meeting, the boardroom, a trade offer worth your time) opens
      // itself — the scene replaces the overlay. No signpost, no extra press.
      // Loop audit F3: and a live room the GM has never been shown (the
      // boardroom queued behind camp) opens once the room ahead of it closes.
      const scene = sceneLedgerRef.current.afterPress(dash, opts?.before ?? dashboard)
      if (scene && !(inRoom && scene.screen === navScreenRef.current)) {
        rollRef.current = 0
        setProcessing(null)
        navigate(scene.screen, scene.params ?? {})
        perf.done(!!receipt)
        return
      }
      // Feature the meatiest fresh story: a bylined press piece first, else the
      // most salient, else simply the first thing that landed.
      const trending = incoming.length
        ? [...incoming].sort((a, b) =>
            ((b.press ? 100 : 0) + (b.salience ?? 0)) - ((a.press ? 100 : 0) + (a.salience ?? 0)))[0]
        : null

      // Gap #7 / bar B2.1 — classify the interruption: decision, story, or silent.
      // "Any mail at all" was too low a bar. Measured over 60 advances of a real
      // season the overlay held on 57, and 18 of those stops were ambient league
      // churn ALONE — other clubs' roster moves, nothing to do with your team.
      // That is neither a decision nor a story, so it belongs in the inbox and
      // not in front of the Continue button.
      //
      // A stop is earned by: a postgame receipt; anything touching your own club
      // (every category except the league-wide bucket); a bylined press piece; a
      // first-of-its-kind story; or one the salience engine rates highly. Note
      // salience is set on very few items, so it widens the net rather than
      // defining it — league churn is filtered by category, not by score.
      // PHASE 0: a routine result rides on the next match-day frame; only a
      // result that is a story (or the season's last) holds its own stop.
      const receiptStops = !!receipt && receiptWorthAStop(receipt, !dash?.nextGame)
      // Spending a beat in its room: the room is the stop. Only a result that
      // earns its own stop interrupts; a routine one rides on the next frame.
      if (inRoom && !receiptStops) {
        if (receipt) lastReceiptRef.current = receipt
        rollRef.current = 0
        setProcessing(null)
        perf.done(false)
        return
      }
      if (!shouldHoldOverlay(incoming, receiptStops)) {
        if (receipt) lastReceiptRef.current = receipt
        perf.done(false)
        // PHASE 0: Continue rolls straight through a quiet league day (nothing
        // for you, no game of yours) to the next thing that matters — the
        // match-day frame, a scene, a real story — like FM's Continue. Bounded,
        // and never past a hard gate or into the summer.
        const nextDec = dash ? routeContinue({ dashboard: dash, screen: 'dashboard', lastRoute: null }) : null
        // In the playoffs too, over the nights only other series play, while his club is in it.
        if (dash && (dash.phase === 'regularSeason' || (dash.phase === 'playoffs' && !dash.playoffSkip)) && dash.day > 0 && nextDec?.kind === 'advance' &&
          rollRef.current < (dash.phase === 'playoffs' ? PLAYOFF_ROLL : 6)) {
          rollRef.current++
          const ms = PACE_MS[readSimSpeed().pace]
          if (ms > 0) setProcessing((p) => (p ? { ...p, dateISO: dash.date } : p))
          rollTimerRef.current = setTimeout(() => { rollTimerRef.current = null; advanceRef.current?.({ before: dash }) }, ms)
          return
        }
        rollRef.current = 0
        setProcessing(null)
        return
      }
      rollRef.current = 0
      lastReceiptRef.current = null

      setProcessing({
        phase: 'done',
        nextGame: dash?.nextGame ?? null,
        incoming,
        trending,
        calendar: cal,
        receipt,
        ...(dash?.date ? { dateISO: dash.date } : {}),
        ...(inbox?.teamInfo ? { teamInfo: inbox.teamInfo } : {}),
      })
      perf.done(!!receipt)
    })()
  }, [client, dashboard, run, navigate])
  advanceRef.current = advanceWithOverlay

  /** One press of Continue. */
  const continueOnce = useCallback(async (): Promise<void> => {
    // Loop audit F2: decide on the engine's state NOW, not on the shell's last
    // refetch. A screen that mutated the world without bumping the refresh bus
    // (the draft's "Sim entire draft") left a stale hard gate here, and the
    // press did nothing at all. A gate that has cleared falls through.
    let fresh: DashboardView | null = dashboard ?? null
    try {
      const r = await client.getDashboard()
      if (r.type === 'dashboard') {
        if (fresh && r.dashboard.continueLabel !== fresh.continueLabel) bumpRefresh()
        fresh = r.dashboard
      }
    } catch { /* fall back to the last dashboard */ }

    // ── THE BEAT-GATE LAW (Gap #1 / bar B2.2) ────────────────────────────
    // One decision, taken by the pure `routeContinue` in engine/career/beatGates.ts:
    // walk into a beat, or spend one, never neither. Deciding gate-by-gate
    // here is what softlocked the game whenever two gates were live at once
    // (each press bounced to the other's screen and the sim never ticked).
    const decision = routeContinue({
      dashboard: fresh,
      screen: navScreenRef.current,
      lastRoute: lastGateRouteRef.current,
    })
    if (decision.kind !== 'advance') setProcessing(null)
    switch (decision.kind) {
      // Hard gates: the engine cannot sim past them, so the escape lives on
      // the screen (auto-pick the draft; "let the coach name him").
      case 'hardGate':
        lastGateRouteRef.current = null
        // PHASE 0: a hard gate that has a one-click fix offers it INLINE,
        // once — no detour through a signposted screen unless you want it.
        if (!decision.alreadyThere && decision.screen === 'leadership') {
          // Loop audit F13: the game's own dialog, both answers named, not an OS box.
          void askChoice({
            // First-hour pass: say what the C does, and when this is (the eve
            // of camp), not just that the game will not move without him.
            title: t('captainGate.title'),
            body: t('captainGate.body'),
            confirmLabel: t('captainGate.coach'),
            cancelLabel: t('captainGate.mine'),
          }).then((ok) => { if (ok) void run(() => client.nameCaptainByCoach()); else navigate('leadership') })
          return
        }
        if (!decision.alreadyThere && decision.screen === 'squad') {
          void askChoice({
            title: 'No legal lineup',
            body: decision.message ?? 'You cannot dress a legal lineup.',
            confirmLabel: 'Let the AGM sign emergency cover',
            cancelLabel: 'Fix it myself',
          }).then((ok) => { if (ok) void run(() => client.signEmergencyCover()); else navigate('squad') })
          return
        }
        // Standing in the war room: hand it to the head scout, or stay and make the calls (Max, 2026-12-21).
        if (decision.screen === 'preDraftMeeting' && decision.alreadyThere) {
          void askChoice({
            title: t('warRoomGate.title'),
            body: t('warRoomGate.body'),
            confirmLabel: t('warRoomGate.delegate'),
            cancelLabel: t('warRoomGate.stay'),
          }).then((ok) => { if (ok) void run(() => client.delegatePreDraftMeeting()) })
          return
        }
        // The season's roles before opening night (work queue T). Walked onto the Roles tab first; in the room,
        // the press asks whether the staff fill the roles he left empty, then the season starts.
        if (decision.screen === 'teamPlanner') {
          if (!decision.alreadyThere) { navigate('teamPlanner', { tab: 'roles' }); return }
          const unset = fresh?.squadRolesUnassigned ?? 0
          const lockIn = (fill: boolean): void => {
            void run(() => client.confirmSquadRoles(fill)).then((r) => {
              if (r) advanceWithOverlay({ before: fresh })
            })
          }
          if (unset === 0) { lockIn(false); return }
          void askChoice({
            title: t('rolesGate.title'),
            body: t('rolesGate.body', { count: unset }),
            confirmLabel: t('rolesGate.useSuggestions'),
            cancelLabel: t('rolesGate.mine'),
          }).then((ok) => { if (ok) lockIn(true) })
          return
        }
        // The roster stop: the emergency fill is the GM's own click, right here.
        if (decision.screen === 'faMarket') {
          void askChoice({
            title: 'Roster still short',
            body: `${decision.message ?? 'The organisation cannot ice a team.'}\nThe emergency option signs the cheapest bodies it takes, one year each.`,
            confirmLabel: 'Sign the emergency bodies',
            cancelLabel: 'Fill it myself',
          }).then((ok) => { if (ok) void run(() => client.signEmergencyRoster()); else navigate('faMarket') })
          return
        }
        // The last press before July 1, with RFAs still undecided.
        if (decision.screen === 'offseason') {
          const men = fresh?.julyFirstPrompt ?? []
          const list = men.map((m) => `${m.name} (${m.position}, ${m.age}): qualify at $${(m.qualifyingOffer / 1e6).toFixed(2)}M`).join('\n')
          void askChoice({
            title: men.length === 1 ? 'One RFA with no decision' : `${men.length} RFAs with no decision`,
            body: `${list}\nWithout a tender, ${men.length === 1 ? 'he walks' : 'they walk'} at noon on July 1, unrestricted, and the club gets nothing.`,
            confirmLabel: 'Let them go',
            cancelLabel: 'Back to the list',
          }).then((ok) => {
            if (!ok) { navigate('offseason'); return }
            void client.answerJulyFirstPrompt().then(() => advanceWithOverlay({ before: fresh }))
          })
          return
        }
        // A rival's counter to your own offer: say who is waiting, and open
        // the trade desk on it.
        if (decision.screen === 'trades') {
          toast(decision.message ?? 'A counter-offer is waiting on your answer.', 'error')
          if (!decision.alreadyThere) navigate('trades')
          return
        }
        if (!decision.alreadyThere) navigate(decision.screen)
        else if (decision.screen === 'leadership')
          toast(t('captainGate.toast'))
        else toast(decision.message ?? 'Settle this screen first, then Continue.', 'error')
        return
      case 'route':
        lastGateRouteRef.current = { screen: decision.gate.screen, label: fresh?.continueLabel ?? '' }
        sceneLedgerRef.current.markShown(decision.gate.key)
        navigate(decision.gate.screen, decision.gate.params ?? {})
        return
      // Attending (or bounced off) a beat: the press ADVANCES the sub-flow in
      // place — no processing overlay, no calendar detour. It still goes
      // through the one advance path, so a game on the next day gets its
      // match-day frame and its result (loop audit F1).
      case 'spend':
        lastGateRouteRef.current = null
        sceneLedgerRef.current.markShown(decision.gate.key)
        rollRef.current = 0
        // Deadline day has an inside: Continue walks the clock one block, and
        // only the press after the buzzer moves the calendar.
        if (decision.gate.key === 'deadline' && fresh?.deadlineClock && !fresh.deadlineClock.closed) {
          await run(() => client.deadlineAdvance('block'))
          if (navScreenRef.current !== 'deadlineDay') navigate('deadlineDay')
          return
        }
        advanceWithOverlay({ inRoom: true, before: fresh })
        return
      default:
        lastGateRouteRef.current = null
    }
    // Loop audit F3: a live room the GM has never been shown (the takeover's
    // development camp, a scene live on load) opens before time moves past it.
    const unseen = sceneLedgerRef.current.unseen(fresh)
    if (unseen) {
      sceneLedgerRef.current.markShown(unseen.key)
      navigate(unseen.screen, unseen.params ?? {})
      return
    }
    // Normal day-advance: FM-style — pop the processing overlay that streams
    // the day's incoming mail, a trending headline, and the month calendar
    // WHILE the sim ticks, then leaves the GM where they were.
    rollRef.current = 0
    advanceWithOverlay({ before: fresh })
  }, [client, dashboard, run, navigate, advanceWithOverlay])

  /** The counter-offer gate for the sim buttons: toast who is waiting and open
   *  the trade desk. True when the press was stopped. */
  const counterGateStop = useCallback((): boolean => {
    const msg = dashboard?.counterOfferGate
    if (!msg) return false
    toast(msg, 'error')
    if (navScreenRef.current !== 'trades') navigate('trades')
    return true
  }, [dashboard, navigate])

  /** +7d and To game: a day at a time, at the GM's pace, until the goal, something he asked to be stopped for, a stop
   *  the engine insists on, or his own Stop (engine/career/simStops.ts). */
  const simDays = useCallback((goal: number | 'game'): void => {
    void run(async () => {
      const { pace, stops } = readSimSpeed()
      let halted = false
      let wake: (() => void) | null = null
      simHaltRef.current = () => { halted = true; wake?.() }
      const toGame = goal === 'game'
      try {
        let stop: SimStop | undefined
        let date = ''
        for (let i = 0; i < (toGame ? 200 : goal) && !halted; i++) {
          if (i > 0 && PACE_MS[pace] > 0) {
            await new Promise<void>((go) => { wake = go; setTimeout(go, PACE_MS[pace]) })
            if (halted) break
          }
          const r = await client.simDay(stops, { first: i === 0, toGame })
          if (r.type !== 'simDay') {
            if (i === 0) return r
            // The days before it were played: say why it stopped and show them.
            if (r.type === 'error') toast(r.message, 'error')
            break
          }
          date = r.day.date
          stop = r.day.stop
          setSimRun({ date, day: i + 1, ...(toGame ? {} : { of: goal }), running: true })
          if (r.day.over) break
        }
        // Deadline day opens its own desk; anything else says why it stopped.
        setSimRun(stop && stop.screen !== 'deadlineDay' ? { date, day: 0, running: false, stop } : null)
        return await client.getDashboard()
      } finally { simHaltRef.current = null; setSimRun((s) => (s?.running ? null : s)) }
    })
  }, [client, run])

  const actions = useMemo<ShellActions>(
    () => ({
      busy,
      continueGame: () => {
        if (continuingRef.current || busyRef.current) return
        if (rollTimerRef.current) { clearTimeout(rollTimerRef.current); rollTimerRef.current = null }
        setSimRun(null)
        continuingRef.current = true
        void (async () => {
          try {
            await continueOnce()
          } finally {
            continuingRef.current = false
          }
        })()
      },
      deadlineAdvance: (to, delegate) => {
        void run(() => client.deadlineAdvance(to, delegate))
      },
      // Sim day / +7d / To game obey the counter-offer gate the same way
      // Continue does: the pointer first, never a silent no-op. (The engine
      // refuses the advance too; this just says it before the round trip.)
      advanceDays: (days: number) => {
        if (counterGateStop()) return
        if (days > 1) simDays(days)
        else { setSimRun(null); void run(() => client.advance(days)) }
      },
      toNextGame: () => {
        if (counterGateStop()) return
        simDays('game')
      },
      skipFreeAgency: () => {
        void run(() => client.skipFreeAgency())
      },
      skipPlayoffs: (to) => {
        void run(() => client.skipPlayoffs(to))
      },
      watchNext: (mode?: WatchMode) => {
        void (async () => {
          if (mode) { setWatchMode(mode); writeWatchMode(mode) }
          // The loading screen is up before the engine starts; its last part is the 3D match's own (MatchViewer).
          const onIce = (mode ?? watchModeRef.current) === 'rink'
          const in3d = onIce && localStorage.getItem('hockeyMatchRenderer') !== '2d'
          noteWatched(onIce)
          if (!busyRef.current) {
            setOpening({ facts: openingFromDashboard(dashboardRef.current), share: 0, onIce })
            if (in3d) preloadMatchModels()
          }
          const part = onIce ? ENGINE_SHARE : 1
          let begun = false
          const res = await run(() => client.watch((o) => {
            setOpening((was) => was && { ...was, share: o.share * part, ...(o.context ? { context: o.context, facts: openingFromContext(o.context) } : {}) })
            // The clubs are known and the game is not played yet: the arena, the sweaters and the programs start now, beside it.
            if (!in3d || begun || !o.clubs) return
            begun = true
            beginPicture(o.clubs, (share) => setOpening((was) => was && { ...was, picture: share * CREATED }))
          }))
          if (res && res.type === 'watch' && res.game) { setWatched(await withModSkinTones(res.game)); return }
          dropPicture()
          setOpening(null)
          if (res) toast('No user fixture next — simmed the day')
        })()
      },
      watchIntl: (fixtureId: number) => {
        void (async () => {
          if (!busyRef.current) setOpening({ facts: { where: '' }, share: 0 })
          const res = await run(() => client.watchIntlGame(fixtureId))
          if (!(res && res.type === 'watch' && res.game)) setOpening(null)
          if (res && res.type === 'watch') {
            if (res.game) { viewerReturnRef.current = 'worldInternational'; setWatched(await withModSkinTones(res.game)) }
            else toast(t('intl.watchUnavailable'))
          }
        })()
      },
    }),
    [busy, client, run, continueOnce, counterGateStop, simDays]
  )

  // Spacebar advances the game (FM-style) — unless a match is open, the user is
  // typing in a field, or a button/link is focused (where space activates it).
  useEffect(() => {
    function onKey(e: KeyboardEvent): void {
      if (e.code !== 'Space' && e.key !== ' ') return
      if (watched || e.repeat) return
      const t = e.target as HTMLElement | null
      const tag = t?.tagName
      // Only bail when the GM is actually typing — space must ADVANCE the game
      // (FM-style) even when a button/link happens to hold focus after a click.
      // preventDefault below stops the focused control from also activating.
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t?.isContentEditable) return
      // In the office the desk is one click away; Continue lives at the desk.
      if (officeOpen) return
      // Space sims the next day everywhere — EXCEPT on the inbox screen, where
      // it first steps through the unread mail (the inbox's own handler does
      // that and consumes the key). Once the inbox is all read, Space sims here.
      const unread = dashboard?.unreadNews ?? 0
      if (nav.screen === 'inbox' && unread > 0) return // inbox handler advances messages
      e.preventDefault()
      actions.continueGame()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [watched, actions, nav, dashboard?.unreadNews, officeOpen])

  // O opens (and closes) the office from any screen.
  useEffect(() => {
    function onKey(e: KeyboardEvent): void {
      if (e.key !== 'o' && e.key !== 'O') return
      if (watched || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      const t = e.target as HTMLElement | null
      const tag = t?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t?.isContentEditable) return
      e.preventDefault()
      if (officeOpen) closeOffice()
      else openOffice()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [watched, officeOpen, openOffice, closeOffice])

  // Deadline day: when the engine holds the sim, walk the GM into the trade
  // office automatically — the draft-day pattern, once a season.
  const deadlineRoutedRef = useRef(false)
  useEffect(() => {
    if (dashboard?.deadlinePending && !deadlineRoutedRef.current) {
      deadlineRoutedRef.current = true
      navigate('deadlineDay')
      toast('Deadline day — the phones are ringing', 'info')
    }
    if (!dashboard?.deadlinePending) deadlineRoutedRef.current = false
  }, [dashboard?.deadlinePending, navigate])

  const closeViewer = useCallback(() => {
    setWatched(null)
    setOpening(null)
    dropPicture()
    // A watched international game hands back to the tournament page.
    setNav({ screen: viewerReturnRef.current ?? 'dashboard', params: {} })
    viewerReturnRef.current = null
    setHistory([])
    bumpRefresh()
  }, [])

  // DEV viewer-truth runner (W1, never packaged): open a PINNED exhibition in
  // the real match screen, and search pinned seeds for the golden scenarios.
  useEffect(() => {
    if (!viewerProbeEnabled()) return
    const api = {
      watch: async (homeId: string, awayId: string, seed: number, engine: 'classic' | 'agent', priorSeed?: number, endsSeries?: 'home' | 'away'): Promise<string> => {
        setWatched(null)
        const res = await client.devWatchFixture(homeId, awayId, seed, engine, priorSeed)
        if (res.type !== 'watch' || !res.game) return res.type === 'error' ? `error: ${res.message}` : 'no game'
        setWatchMode('rink')
        setIceStart(null)
        // (the handshake line follows a series only: said here, the game gets one)
        const played = (side: 'home' | 'away'): string[] => [...new Set(res.game!.stream.flatMap((e) => (e.type === 'frame' ? e[side].map((m) => m.player as string) : [])))]
        if (endsSeries) res.game.after = { winner: endsSeries, dressed: { home: played('home'), away: played('away') }, captains: {}, title: '', detail: '' }
        setWatched(await withModSkinTones(res.game))
        return `${res.game.awayAbbr}@${res.game.homeAbbr} · ${res.game.stream.length} events`
      },
      find: async (engine: 'classic' | 'agent', seeds: number[], opponents?: string[]): Promise<unknown> => {
        const res = await client.devFindScenarios(engine, seeds, opponents)
        return res.type === 'devScenarios' ? res : { error: res.type === 'error' ? res.message : res.type }
      },
      /** How a pinned game ends: its last period and whether it took a shootout. */
      ending: async (homeId: string, awayId: string, seed: number): Promise<{ period: number; so: boolean }> => {
        const res = await client.devWatchFixture(homeId, awayId, seed, 'agent')
        if (res.type !== 'watch' || !res.game) throw new Error(res.type === 'error' ? res.message : res.type)
        return { period: res.game.stream.reduce((m, e) => Math.max(m, e.period), 0), so: res.game.stream.some((e) => e.type === 'shootoutStart') }
      },
      close: (): void => closeViewer(),
    }
    ;(window as unknown as { __reel?: unknown }).__reel = api
    return () => { delete (window as unknown as { __reel?: unknown }).__reel }
  }, [client, closeViewer])

  /** Default name for a manual save — the club and the season you're in. */
  const suggestedSaveName = dashboard
    ? `${dashboard.userTeam.name} ${dashboard.year}`
    : props.team.name

  /** Write the career to a slot. Called by the save manager (named slot or an
   *  overwrite) and by the quick Save button (the unnamed default slot). */
  const writeSave = async (slot: string, name: string): Promise<void> => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    try {
      const res = await client.exportSave(name)
      if (res.type === 'save') {
        await saveCareer(slot, res.snapshot)
        toast(`Saved “${name}”`, 'success')
      } else if (res.type === 'error') {
        toast(`Save failed: ${res.message}`, 'error')
      } else {
        toast('Save failed: unexpected worker response', 'error')
      }
    } catch (err) {
      toast(`Save failed: ${err instanceof Error ? err.message : String(err)}`, 'error')
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  const onSave = (): void => {
    void writeSave(SAVE_SLOT, suggestedSaveName)
  }

  // Keyboard shortcuts and the "?" list of them (lib/shortcuts.ts).
  const [keysOpen, setKeysOpen] = useState(false)
  const onSaveRef = useRef(onSave)
  onSaveRef.current = onSave
  const saveByKey = useCallback(() => onSaveRef.current(), [])
  useShortcuts({ nav: navApi, watched: watched !== null, officeOpen, overlayOpen: keysOpen, setOverlay: setKeysOpen, onSave: saveByKey })

  // Settings → Report a problem adds this career to the report folder (lib/bugReport.ts).
  const reportCtxRef = useRef<Record<string, unknown>>({})
  const lastScreenRef = useRef<string>(nav.screen)
  if (nav.screen !== 'settings') lastScreenRef.current = nav.screen
  reportCtxRef.current = { club: props.team.name, engineVersion: props.engineVersion, date: dashboard?.date ?? null, phase: dashboard?.phase ?? null, screenBefore: lastScreenRef.current }
  useEffect(() => {
    setReportSource(async () => {
      const res = await client.exportSave('Problem report')
      return res.type === 'save' ? { json: saveText(res.snapshot), context: reportCtxRef.current } : null
    })
    return () => setReportSource(null)
  }, [client])

  /** Ironman off, for good: the career moves to a normal save, then its Ironman file goes. */
  const leaveIronman = async (): Promise<void> => {
    if (busyRef.current) return
    if (!(await askChoice({ title: t('saves.ironmanLeaveTitle'), body: t('saves.ironmanLeaveBody'), confirmLabel: t('saves.ironmanLeave'), cancelLabel: t('common.cancel') }))) return
    busyRef.current = true
    setBusy(true)
    try {
      const was = await client.exportSave(suggestedSaveName)
      if (was.type !== 'save' || !was.snapshot.ironman) return
      const { ironman: _gone, ...plain } = was.snapshot
      await saveCareer(newSaveSlot(suggestedSaveName), plain)
      const res = await client.leaveIronman()
      if (res.type === 'error') { toast(res.message, 'error'); return }
      await deleteCareerSave(slotFor('', was.snapshot))
      bumpRefresh()
      toast(t('saves.ironmanLeft'), 'success')
    } catch (err) {
      toast(`Save failed: ${err instanceof Error ? err.message : String(err)}`, 'error')
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  /** Load a chosen slot into the running career (F6: the GM picks the save;
   *  it no longer silently opens whichever file was newest). */
  const openSlot = (slot: string, label: string): void => {
    void (async () => {
      if (busyRef.current) return
      busyRef.current = true
      setBusy(true)
      try {
        // An Ironman career is written before it is left, so its own row is never a way back.
        if (ironmanRef.current.on) await autosaveNow()
        const opened = await loadCareerOrRecover(slot, label)
        if (!opened) return
        const { snapshot } = opened
        if (!(await checkSaveMods(snapshot.mods))) return
        const res = await client.importSave(snapshot)
        if (res.type === 'error') {
          toast(`Load failed: ${res.message}`, 'error')
          return
        }
        void syncCardCollection(client)
        // another save can be another club: the logo, the colours and every "is this mine" check follow it
        props.onClub(await clubInCareer(client, props.team.name))
        resetNameIndex() // the loaded world may have different players
        resetPhoneSeen()
        sceneLedgerRef.current.reset()
        pregameShownRef.current = null
        setNav({ screen: 'dashboard', params: {} })
        setHistory([])
        setSavesOpen(false)
        bumpRefresh()
        toast(opened.recoveredWhen ? t('saves.recovered', { when: opened.recoveredWhen }) : `Loaded “${label}”`, 'success')
      } catch (err) {
        toast(`Load failed: ${err instanceof Error ? err.message : String(err)}`, 'error')
      } finally {
        busyRef.current = false
        setBusy(false)
      }
    })()
  }

  // Loop audit F4: something already owns the screen — the processing overlay
  // or a live scene's room — so the phone and the presser wait their turn.
  const overlayHold =
    processing !== null || wrappedLive || cupNightLive ||
    liveBeatGates(dashboard).some((g) => g.key !== 'scoutDigest' && g.screen === nav.screen)

  return (
    <UserTeamContext.Provider value={props.team.teamId}>
    <NavContext.Provider value={navApi}>
      <ActionsContext.Provider value={actions}>
        <TeamColorsProvider>
        <FaceClubsProvider>
        {keysOpen && <ShortcutOverlay screen={watched ? 'match' : nav.screen} onClose={() => setKeysOpen(false)} />}
        {opening && !watched && <MatchLoading facts={opening.facts} share={opening.share + (1 - ENGINE_SHARE) * (opening.picture ?? 0)} step="game"
          {...(opening.onIce ? { mode: opening.mode ?? null, onMode: (mode) => setOpening((was) => was && { ...was, mode }) } : {})} />}
        {watched ? (
          <div className="match-fullbleed" style={appTheme}>
            {watchMode === 'sim' ? (
              <SimView
                game={watched}
                onClose={closeViewer}
                onWatchOnIce={(absT) => { setIceStart({ game: watched, absT }); setWatchMode('rink'); writeWatchMode('rink') }}
              />
            ) : (
              <MatchViewer game={watched} onClose={closeViewer} {...(opening ? { openingFrom: ENGINE_SHARE, openingContext: opening.context, pickedMode: opening.mode ?? null } : {})}
                startAtAbsT={iceStart?.game === watched ? iceStart.absT : 0} />
            )}
          </div>
        ) : (
          <div className="app-shell" style={appTheme}>
            <div className="app-body">
              <SideNav dashboard={dashboard} />
              <div className="app-right">
                <RinkLines variant="flow" />
                <TopNav
                  teamId={props.team.teamId}
                  clubName={props.team.name}
                  clubAbbr={props.team.abbreviation}
                  dashboard={dashboard}
                  busy={busy}
                  engineVersion={props.engineVersion}
                  onSave={onSave}
                  onLoad={() => setSavesOpen(true)}
                  onOffice={openOffice}
                  officeNote={officeUnavailableNote(officeStatus)}
                />
                {nav.screen === 'dashboard' && <LeagueTicker dashboard={dashboard} />}
                <CommandPalette />
                <PhoneCallOverlay
                  hold={overlayHold || interruptOwner === 'presser' || textsLive || (officeOpen && !officePhone)}
                  onLive={setPhoneLive}
                  floating={officeOpen}
                  onDone={(acted) => { setOfficePhone(false); if (acted) closeOffice() }}
                />
                {/* MEDIA-BEAT: pressers are back — rare (≤1 per 12 days), about
                  * a named situation, and one click to send the PR director. */}
                <PhoneTextOverlay onLive={setTextsLive} />
                <PressConference hold={overlayHold || interruptOwner === 'phone' || textsLive} onLive={setPresserLive} />
                <SubTabBar dashboard={dashboard} />
                {simRun && <SimRunStrip run={simRun} onStop={simHalt} onClose={simRunClose} />}
                <div className="shell-main">
                  <MotionConfig reducedMotion={a11yMotion ? 'always' : 'user'}>
                    {/* SHIP-BLOCKER FIX: this used to be an AnimatePresence with
                      * mode="wait" and an exit animation. Under StrictMode's
                      * double-mount (React 19 + framer-motion 12) the exit never
                      * completed, and mode="wait" holds the incoming child until
                      * it does — so the sidebar highlighted the new destination,
                      * the shell knew the screen had changed, and the OLD screen
                      * stayed on the glass. Every destination in the app was
                      * unreachable; only the dashboard ever rendered.
                      *
                      * A screen swap must not depend on an animation finishing.
                      * Keying a plain motion.div gives the same entrance polish —
                      * React unmounts the old subtree the moment the key changes —
                      * with no exit to deadlock on. */}
                    <motion.div
                      key={nav.screen}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                    >
                      <ScreenBoundary screen={nav.screen}>
                        <ScreenRouter screen={nav.screen} params={nav.params} />
                      </ScreenBoundary>
                    </motion.div>
                  </MotionConfig>
                </div>
              </div>
            </div>
          </div>
        )}
        <PlayerActionMenu />
        {/* Right click on a line of text: "this line is off". The test version only. */}
        {(import.meta.env.DEV || (window as unknown as { hockey?: { devViewerProbe?: boolean } }).hockey?.devViewerProbe === true) &&
          <LineFlagMenu screen={watched ? 'match' : officeOpen ? 'office' : nav.screen} />}
        {/* First-season mentor (docs/MENTOR.md): a card beside the game, never a gate. */}
        <MentorCard mentor={dashboard?.mentor} hidden={!!watched || !!processing || officeOpen} />
        {/* First-encounter hints (EXCELLENCE B1.3): one line under the real control, silent if the GM just acts. */}
        <HintLine hidden={!dashboard || !!watched || !!processing || officeOpen} />
        {officeMounted && !watched && (
          <OfficeBoundary onError={() => { toast('The office hit a problem — back at the desk.', 'error'); setOfficeOpen(false); setOfficeMounted(false) }}>
            <OfficeHub
              key={dashboard?.userTeam.teamId ?? ''}
              active={officeOpen}
              quiet={quiet}
              dashboard={dashboard}
              onClose={closeOffice}
              onNavigate={navigate}
              onTakeCall={() => setOfficePhone(true)}
            />
          </OfficeBoundary>
        )}
        <ChoiceDialogHost />
        {/* Opening a card pack (docs/CARD-PACKS.md), from any screen or the office. */}
        <PackOpeningHost />
        {/* Season Wrapped: plays the year the draft just closed as an event,
          * and any yearbook page on request. Held while a match is on screen. */}
        {/* The night the Cup was won (or lost), once, when the final was not watched to its end in 3D; then the mail about it. */}
        <CupNightHost onLive={setCupNightLive} suppressed={!!watched || !!processing} theme={appTheme} onDone={(mail) => navigate('inbox', mail ? { newsId: mail } : undefined)} />
        <WrappedHost onLive={setWrappedLive} suppressed={!!watched} onOpenYearbook={() => navigate('yearbook')} />
        {savesOpen && (
          <SaveManager
            mode="manage"
            suggestedName={suggestedSaveName}
            busy={busy}
            onLoad={openSlot}
            onSave={writeSave}
            ironman={ironman}
            onLeaveIronman={leaveIronman}
            onClose={() => setSavesOpen(false)}
          />
        )}
        {processing && !watched && (
          <ProcessingOverlay
            data={processing}
            busy={busy}
            onContinue={actions.continueGame}
            onClose={() => setProcessing(null)}
            onOpenMessage={() => { setProcessing(null); navigate('inbox') }}
            onWatch={() => { setProcessing(null); actions.watchNext('rink') }}
            onSimView={() => { setProcessing(null); actions.watchNext('sim') }}
            onOpenBoxScore={(gameId) => {
              setProcessing(null)
              navigate('matchcenter', gameId ? { gameId } : {})
            }}
          />
        )}
        </FaceClubsProvider>
        </TeamColorsProvider>
      </ActionsContext.Provider>
    </NavContext.Provider>
    </UserTeamContext.Provider>
  )
}

/** The office must never take the game down with it: any render error drops back to the desk. */
class OfficeBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  constructor(props: { onError: () => void; children: ReactNode }) {
    super(props)
    this.state = { failed: false }
  }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  override componentDidCatch(error: Error): void {
    setCrashScreen('office')
    reportCrash('window', error)
    this.props.onError()
  }

  override render(): ReactNode {
    return this.state.failed ? null : this.props.children
  }
}

/**
 * One broken screen must never blank the whole app: catch render errors and
 * show them in place. Keyed remount (via `screen`) clears the error when the
 * user navigates elsewhere.
 */
class ScreenBoundary extends Component<
  { screen: ScreenId; children: ReactNode },
  { error: Error | null; lastScreen: ScreenId }
> {
  constructor(props: { screen: ScreenId; children: ReactNode }) {
    super(props)
    this.state = { error: null, lastScreen: props.screen }
  }

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error }
  }

  static getDerivedStateFromProps(
    props: { screen: ScreenId },
    state: { error: Error | null; lastScreen: ScreenId }
  ): { error: Error | null; lastScreen: ScreenId } | null {
    if (props.screen !== state.lastScreen) return { error: null, lastScreen: props.screen }
    return null
  }

  override componentDidCatch(error: Error): void {
    setCrashScreen(this.props.screen)
    reportCrash('window', error)
  }

  override render(): ReactNode {
    if (this.state.error) {
      return (
        <Notice kind="danger">
          This screen hit an error: {this.state.error.message}. Navigate elsewhere and back to
          retry.
        </Notice>
      )
    }
    return this.props.children
  }
}

function ScreenRouter(props: { screen: ScreenId; params: NavParams }): JSX.Element {
  switch (props.screen) {
    // ── Front Office ──
    case 'dashboard':
      return <DashboardScreen />
    case 'board':
      return <BoardScreen />
    case 'staffMeeting':
      return <StaffMeetingScreen />
    case 'jobMarket':
      return <JobMarketScreen />
    case 'delegation':
      return <DelegationScreen />
    case 'staffDeals':
      return <StaffDealsScreen key={props.params.staffId} {...(props.params.staffId ? { staffId: props.params.staffId } : {})} />
    case 'scoutProfile':
      return <ScoutProfileScreen scoutId={props.params.scoutId ?? ''} />
    case 'staffProfile':
      return <StaffProfileScreen key={props.params.staffId} staffId={props.params.staffId ?? ''} />

    // ── News ──
    case 'inbox':
      return <InboxScreen />

    // ── Team (mega-screen with sub-tab router) ──
    case 'squad':
    case 'teamStats':
    case 'report':
    case 'personnel':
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
      return <TeamScreen tab={props.screen} />

    // ── League (mega-screen with sub-tab router) ──
    case 'leagueOverview':
    case 'standings':
    case 'leagueSchedule':
    case 'stats':
    case 'leagueLeaders':
    case 'leagueTeamStats':
    case 'leagueTransactions':
    case 'leagueScoreboard':
    case 'leagueHistory':
    case 'scouting':
    case 'scoutingCentre':
    case 'scoutingShortlist':
    case 'scoutingPlayers':
    case 'scoutingFocus':
    case 'scoutingCoverage':
    case 'scoutingDraft':
    case 'draft':
    case 'offseason':
    case 'playoffs':
    case 'playoffStats':
      return <LeagueScreen tab={props.screen} />

    // ── World (wider-world competitions) ──
    case 'world':
      return <WorldScreen tab="leagues" />
    case 'worldInternational':
      return <WorldScreen tab="international" />
    case 'nation':
      return <NationScreen key={props.params.nation} nation={props.params.nation ?? ''} />

    // ── Data Hub (Analytics) ──
    case 'dataHub':
      return <DataHubScreen />

    // ── Player profile (overlay/shared) ──
    case 'player':
      return props.params.playerId ? (
        <PlayerProfileScreen playerId={props.params.playerId} />
      ) : (
        <Notice kind="warn">No player selected.</Notice>
      )

    // ── Shared screens ──
    case 'matchcenter':
      return <MatchCenterScreen {...(props.params.gameId ? { gameId: props.params.gameId } : {})} />
    case 'calendar':
      return <CalendarScreen />
    case 'feed':
      return <FeedScreen {...(props.params.teamId ? { beatTeamId: props.params.teamId } : {})} />
    case 'devCamp':
      return <DevCampScreen />
    case 'trainingCamp':
      return <TrainingCampScreen />
    case 'leadership':
      return <LeadershipScreen />
    case 'negotiation':
      return <NegotiationScreen />
    case 'faMarket':
      return <FreeAgentMarketScreen />
    case 'trades':
      return <TradesScreen />
    case 'waivers':
      return <WaiverWireScreen />
    case 'boardMeeting':
      return <BoardMeetingScreen />
    case 'seasonReview':
      return <BoardMeetingScreen variant="review" />
    case 'staffBriefing':
      return <StaffBriefingScreen />
    case 'scoutMeeting':
      return <ScoutMeetingScreen />
    case 'preDraftMeeting':
      return <PreDraftMeetingScreen />
    case 'warRoom':
      return <WarRoomScreen />
    case 'deadlineDay':
      return <DeadlineDayScreen />
    case 'draftLottery':
      return <DraftLotteryScreen />
    case 'combine':
      return <CombineScreen />
    case 'gmCareer':
      return <GMCareerScreen />
    case 'phone':
      return <PhoneScreen />
    case 'cards':
      return <CardsScreen />
    case 'mediaCircuit':
      return <MediaCircuitScreen />
    case 'achievements':
      return <AchievementsScreen />
    case 'mentorship':
      return <MentorshipScreen />
    case 'lockerRoom':
      return <Notice kind="info">Locker room — navigate via Team &gt; Roster.</Notice>
    case 'settings':
      return <SettingsScreen />
    case 'encyclopedia':
      return <EncyclopediaScreen />

    // ── Legacy aliases (redirect to renamed equivalents) ──
    case 'schedule':
      return <ScheduleScreen />
    case 'history':
      return <HistoryScreen />
    case 'yearbook':
      return <YearbookScreen />
  }
}
