import { useContext, useEffect, useMemo, useRef, useState, useCallback, type CSSProperties } from 'react'
import {
  MatchTimeline,
  type MatchView,
  generateCommentary,
  type CommentaryLine,
} from '@render2d'
import type { MatchRenderer, PlayerLabels } from '@render2d'
import { RinkRenderer } from '@render2d'
import { LINESMAN_HELMET, REF_HELMET, Rink3dRenderer, type CameraPreset, type DirectorPace } from '@render3d'
import { loadManFace } from '@render3d/manFace'
import { readDirectorPace, readMatchCamera, writeDirectorPace, writeMatchCamera } from './lib/matchCamera'
import { outdoorLine } from './lib/soulText'
import { GOAL_SEQ } from '@render3d/rink3dRenderer'
import { PlaybackAxis, playbackMarks, revealed } from '../render2d/playback/marks'
import { BarButton, BarChoice, BarMenu, PlaybackBar } from './components/playback/PlaybackBar'
import { VolumeControl } from './components/playback/VolumeControl'
import { ClipPanel, clipDraftOf, type ClipDraft } from './components/playback/ClipPanel'
import { EventList } from './components/playback/EventList'
import { HelmetOptions } from './components/playback/MyReplays'
import { buildReplay, replayBridge, saveReplay, useMyReplays } from './lib/replays'
import { toast } from './components/store'
import { viewerProbeEnabled, type ProbeFrame, type ProbeGeometry, type ProbeViewerState } from '@render3d/viewerProbe'
import { runViewerTruth, type VTCue, type VTEvent, type VTGoal, type VTInput, type VTTimer } from '@render3d/viewerTruth'
import { judgeFaceoffDots } from '@engine/analysis/faceoffRule'
import { plateName } from './lib/plateName'
import { periodBases } from '@render2d/timeline'
import { liveIdentity } from '@render2d/clubArt/liveIdentity'
import type { WatchedGame } from '../worker/protocol'
import { MatchSfx } from './lib/sfx'
import { planGameSfx } from './lib/sfxPlan'
import { MatchSoundscape } from './lib/matchSoundscape'
import { houseSize } from './lib/crowdModel'
import { planAfterSound, planShowSound } from './lib/showSounds'
import { MATCH_AUDIO_EVENT, readMatchAudio } from './lib/matchAudio'
import { CaptionDesk, captionFits, overlayOwner, WIDE, type ShotOn } from './lib/captions'
import { readFramePacing, writeFramePacing, type FramePacing } from './lib/matchGraphics'
import { planFor, currentSpeed, nextActiveJump, SKIP_SPEED } from '../render2d/playbackDirector'
import type { SpeedSegment, WatchMode } from '../render2d/playbackDirector'
import {
  buildMatchIndex, computeMatchStats, buildIntermission, buildPostgame, rateMatch, assistantLiveLine,
  type IntermissionDecisionPort, type IntermissionReport, type MatchIndex, type MatchStats, type PostgameReport,
} from '../render2d/matchday'
import {
  DeadAir, IntermissionScreen, LiveMatchPanel, PostgameScreen, type SideTab,
} from './components/matchday/MatchDayScreens'
import { sideInks } from './components/matchday/MatchDayPanels'
import { EventCursor } from '../render2d/eventCursor'
import type { GoalEvent, StoppageReason } from '@domain'
import { nominalGoal, playAbsT } from '@domain'
import { Icons } from './components/icons'
import { Icon } from './components/primitives'
import { SimContext } from './hooks/useSim'
import type { BroadcastContext } from '@engine/story/broadcastStorylines'
import { afterCards } from '../render2d/broadcast/afterScript'
import { ShowDesk } from '../render2d/broadcast/showDesk'
import { nightMan } from '../render2d/broadcast/pregameScript'
import { directBroadcast, openForWatchMode, stableSeed, powerPlayWindows, ppSecondsLeft, streamClockMap } from '../render2d/broadcast/director'
import type {
  BroadcastPlan, BroadcastProjector, BroadcastShotConsumer, CommentaryCue, OverlayCue, PresentationCue,
} from '../render2d/broadcast/types'
import { readPresentation, writePresentation, type PresentationSetting } from './lib/broadcastPresentation'
import { fallbackBroadcastContext, ppRemaining } from './lib/broadcastContext'
import { BroadcastOverlayLayer, ReplayPlate, ReplayWipe, Scorebug, WIPE_COVER_MS } from './components/broadcast/BroadcastOverlays'
import { BenchCam, FlowStrip, StoryLowerThird } from './components/broadcast/StoryOverlays'
import { FEED_KEEP, LiveFeed } from './components/matchday/LiveFeed'
import { WarmCards } from './components/broadcast/WarmCards'
import { MatchLoading, openingFromContext } from './components/broadcast/MatchLoading'
import { discColours, matchColours, pictureNow, takePicture } from './lib/earlyPicture'
import { classicTonight, STRENGTHS, writeClassic } from './lib/classicLook'
import { t } from './i18n'
import { shootoutTakes, takeAt } from '@render2d/broadcast/shootout'
import { ShootoutBug } from './components/broadcast/ShootoutBug'
import './components/broadcast/classic.css'
import { WATCH_MODES } from './lib/watchModes'
import { breathe, CREATED, type OpeningStep } from '@render3d/opening'
import { liveHeatOf, planLiveStory, type LiveBeat, type LiveStoryPlan } from '@engine/story/liveStory'
import { computeGameHeat, gameHeatAt, type GameHeat } from '@engine/story/rivalryHeat'
import { pairKey } from '@engine/shared/heat'
import {
  bigGoals, goalFromEnd, goalReplayPackage, periodReel, replaySpeedAt, stoppageReplays, type ReplayClip, type ReplayKind, type StoppageReplay,
} from '../render2d/broadcast/replayPackage'
import { buildGameFlow, chancesBetween, momentumAt, momentumNews, planLines, planLineUp, planTurnAt, planTurnStep, shotsUpTo, type BigChance, type GameFlow } from './lib/gameFlow'
import { clubLogoUrl } from './components/Crest'
import { sweaterOf } from './components/FaceClubs'
import { portraitCanvas } from './components/JerseyPortrait'
import { getPortrait } from './lib/mods'
import { titleYear } from '@engine/shared/seasonLabel'

// ── Constants ──────────────────────────────────────────────────────────────────

const MUTED = 'var(--muted)'
const PANEL = 'var(--bg1)'

const CAMERA_PRESETS: CameraPreset[] = ['director', 'broadcast', 'action', 'helmet', 'overhead', 'endzone', 'follow']
const CAMERA_LABELS: Record<CameraPreset, string> = {
  director: 'Director', broadcast: 'Broadcast', action: 'Action', helmet: 'Helmet', overhead: 'Overhead', endzone: 'Endzone', follow: 'Follow',
}
const CAMERA_HINTS: Partial<Record<CameraPreset, string>> = {
  director: 'The broadcast view, cutting to other cameras when the play calls for it',
  action: 'The broadcast view, closer in',
  helmet: 'Through one player’s eyes',
}
const DIRECTOR_PACES: ReadonlyArray<{ id: DirectorPace; label: string; hint: string }> = [
  { id: 'calm', label: 'Calm', hint: 'Few cuts: breakaways, sieges and goals' },
  { id: 'normal', label: 'Normal', hint: 'A cut or two a minute, more at the whistles' },
  { id: 'lively', label: 'Lively', hint: 'The most cuts and helmet cameras' },
]
const LS_RENDERER = 'hockeyMatchRenderer'
const LS_REPLAYS = 'hockeyMatchReplays'
const LS_PANEL = 'hockeyMatchPanel'
const LS_STORY = 'hockeyMatchStory'
const LS_CHANCES = 'hockeyMatchBigChances'
/** The last look at the men after a horn, before the highlights or the final screen: asked for this long before it (s). */
const HORN_ARM_S = 0.5
/** The final score is up for the last of the winners' picture (s), once they stand together. */
const FINAL_CARD_S = 2.6
/** Replay package: the extra goal angles, and the intermission highlight reel (both on by default). */
const LS_REPLAY_ANGLES = 'hockeyMatchReplayAngles'
const LS_PERIOD_REEL = 'hockeyMatchPeriodReel'

/** The story layer (story lower-thirds, bench cam, flow strip): on by default. */
function readFlag(key: string): boolean {
  try { return localStorage.getItem(key) !== 'off' } catch { return true }
}
function writeFlag(key: string, on: boolean): void {
  try { localStorage.setItem(key, on ? 'on' : 'off') } catch { /* ignore */ }
}
/** Condensed modes pull at most this many skipped big chances into the cut. */
const CHANCE_PULLS_MAX = 4
/** A pulled chance plays from this many seconds before the shot … */
const CHANCE_LEAD_S = 6
/** … to this many after it. */
const CHANCE_TAIL_S = 3
/** Lower-thirds are caught up after a cut only if this fresh (bench beats: 40 s). */
const STORY_CATCHUP_LT_S = 15
const STORY_CATCHUP_BENCH_S = 40
const EMPTY_STORY: LiveStoryPlan = { beats: [], room: {} }

/** Director overlay windows (absolute s) a story graphic must stay out of. */
function overlayBusy(plan: BroadcastPlan): Array<[number, number]> {
  const out: Array<[number, number]> = []
  for (const c of plan.game) {
    if (c.channel !== 'overlay' || c.data.kind === 'powerPlay' || c.data.kind === 'playerTag' || c.data.kind === 'faceoffLines') continue
    const from = c.at + (c.delayMs ?? 0) / 1000
    out.push([from, from + c.holdMs / 1000])
  }
  return out
}

/**
 * Goal replays are a SETTING, never a "Watch replay" button (the owner's rule:
 * no click-here-for-the-event buttons; play always just advances). 'auto' =
 * replays in Full / Extended, none in Key Moments (which is the short reel).
 */
type ReplayPref = 'auto' | 'on' | 'off'
function readReplayPref(): ReplayPref {
  try {
    const v = localStorage.getItem(LS_REPLAYS)
    if (v === 'auto' || v === 'on' || v === 'off') return v
  } catch { /* ignore */ }
  return 'auto'
}
function writeReplayPref(v: ReplayPref): void {
  try { localStorage.setItem(LS_REPLAYS, v) } catch { /* ignore */ }
}
/** With no replay the goal banner stays up until the on-ice goal sequence is over (game time). */
const REPLAY_AFTER_S = GOAL_SEQ.end + 0.2
/** A whistle's replay is made ready from this long before it cuts in (game s). */
const REPLAY_AHEAD_S = 4
/** How much of the celebration plays before the replay cuts in (game s after the goal; the director's shots end a quarter second later, when the wipe has shut). */
const GOAL_SHOWN = { plain: 8.35, big: 10.45 } as const

function replaysOn(pref: ReplayPref, mode: PlaybackMode): boolean {
  return pref === 'on' || (pref === 'auto' && mode !== 'key')
}

/**
 * A replay on screen: the goal package (main replay + extra angles), one
 * stoppage replay (big save / big hit), or the intermission reel. The live
 * moment is held while it runs and every clip ends where it should; Space,
 * Enter or Esc skips the rest (the reel also has a SKIP button).
 */
interface ReplaySession {
  kind: 'goal' | 'stoppage' | 'reel'
  clips: ReplayClip[]
  i: number
  /** reel: the intermission it leads into, and a fast-forward to resume after it. */
  period?: number
  resumeJumpTo?: number | null
}
interface ReplayCaption {
  session: ReplaySession['kind']
  clip: ReplayClip
  i: number
  n: number
  period?: number
}

const surnameOf = (full: string): string => {
  const parts = full.trim().split(/\s+/)
  return parts[parts.length - 1] ?? full
}
const PERIOD_WORDS = ['', '1ST', '2ND', '3RD']
/** "GOAL · Kowalski (Brandt, Okafor) · 12:41" — the scorebug's voice: labels, no sentences. */
function clipCaption(clip: ReplayClip, names: Record<string, string>): string {
  const last = (id: string | undefined): string => (id ? plateName(id, names) : '')
  const m = Math.floor(Math.max(0, clip.t) / 60)
  const clock = `${m}:${String(Math.floor(Math.max(0, clip.t) % 60)).padStart(2, '0')}`
  const [a, b, ...more] = clip.who
  if (clip.tag === 'SO') return clip.angleLabel + '  /  ' + last(a)
  switch (clip.kind) {
    case 'goal': {
      const helpers = [b, ...more].filter((x): x is string => !!x).map(last)
      return `${clip.tag} · ${last(a)}${helpers.length ? ` (${helpers.join(', ')})` : ''} · ${clock}`
    }
    case 'bigSave': return `SAVE · ${last(a)} on ${last(b)} · ${clock}`
    case 'bigHit': return `${clip.tag} · ${last(a)} on ${last(b)} · ${clock}`
    case 'fight': return `FIGHT · ${last(a)} and ${last(b)} · ${clock}`
    default: return `${clip.tag} · ${last(a)} · ${clock}`
  }
}

// Plan-relative nudge multipliers (relative to current plan speed)
const NUDGE_MULTIPLIERS = [0.25, 0.5, 1, 1.5, 2] as const
const ON_OFF = [{ id: 'on', label: 'On' }, { id: 'off', label: 'Off' }] as const

type PlaybackMode = WatchMode
/**
 * hero → pregame → playing ⇄ intermission → … → postgame. The intermission
 * and the postgame are screens IN the flow (UX audit F-3/F-5): the game pauses
 * on them and one Continue moves on.
 */
type Phase = 'hero' | 'pregame' | 'playing' | 'intermission' | 'after' | 'postgame'

/** Where the opening stands as this screen takes it over. */
const shareNow = (): { share: number; step: OpeningStep } => { const p = pictureNow(); return { share: p.share * CREATED, step: p.step } }

/** Side-panel preference: which tab, or closed. */
function readPanelPref(): SideTab | 'closed' {
  try {
    const v = localStorage.getItem(LS_PANEL)
    if (v === 'stats' || v === 'ratings' || v === 'feed' || v === 'closed') return v
  } catch { /* ignore */ }
  return 'stats'
}
function writePanelPref(v: SideTab | 'closed'): void {
  try { localStorage.setItem(LS_PANEL, v) } catch { /* ignore */ }
}

/** Wall time spent on each gap between highlights (clock spin + the read). */
const FF_SPIN_MS = 900
const FF_READ_MS = 2600
/** Only gaps longer than this (game seconds) earn the longer read. */
const FF_READ_MIN_GAP_S = 75

// ── Module-level singletons (survive re-renders, disposed on unmount) ──────────

const sfx = new MatchSfx()

/** A game-clock jump bigger than this (seek, fast-forward, replay) passes cues
 *  without firing them — the broadcast only calls what it actually showed. */
const CUE_JUMP_S = 4

/** Does this renderer take the director's camera/moment requests? (3D, later.) */
function shotConsumerOf(r: unknown): BroadcastShotConsumer | null {
  return r && typeof (r as BroadcastShotConsumer).requestShot === 'function' ? (r as BroadcastShotConsumer) : null
}
function projectorOf(r: unknown): BroadcastProjector | null {
  return r && typeof (r as BroadcastProjector).projectPlayer === 'function' ? (r as BroadcastProjector) : null
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function readRendererPref(): '2d' | '3d' {
  try {
    const v = localStorage.getItem(LS_RENDERER)
    if (v === '2d' || v === '3d') return v
  } catch { /* ignore */ }
  return '3d'
}
function writeRendererPref(v: '2d' | '3d'): void {
  try { localStorage.setItem(LS_RENDERER, v) } catch { /* ignore */ }
}

/** Find the goal event closest to (but not after) a given absT. */
function findGoalEventAt(
  cursor: EventCursor,
  targetAbsT: number,
  tolerance = 2,
): GoalEvent | null {
  let best: GoalEvent | null = null
  let bestDiff = Infinity
  for (const { absT, ev } of cursor.all) {
    if (ev.type !== 'goal' || nominalGoal(ev)) continue
    const diff = Math.abs(absT - targetAbsT)
    if (diff <= tolerance && diff < bestDiff) {
      bestDiff = diff
      best = ev
    }
  }
  return best
}

/** Absolute game seconds → "P2 12:34" countdown label (for the FF clock spin). */
function _absToClock(absT: number): string {
  const period = absT < 3600 ? Math.floor(absT / 1200) + 1 : 4
  const within = absT - (period - 1) * 1200
  const remain = Math.max(0, 1200 - within)
  const mm = Math.floor(remain / 60)
  const ss = Math.floor(remain % 60)
  const label = period >= 4 ? 'OT' : `P${period}`
  return `${label} ${mm}:${String(ss).padStart(2, '0')}`
}

// ── Component ──────────────────────────────────────────────────────────────────

const benchOwner = (b: LiveBeat): { players: string[] } => ({ players: b.playerId ? [b.playerId] : [] })

export function MatchViewer(props: {
  game: WatchedGame
  onClose: () => void
  /** Pregame context supplied directly (dev harness). Normally fetched. */
  broadcast?: BroadcastContext
  /** Pick the game up at this absolute game second (the Sim view's hand-over);
   *  0 / absent = the normal "drop the puck" start. */
  startAtAbsT?: number
  /** Where the loading bar stands when this screen takes it over (the engine's part is done), 0..1. */
  openingFrom?: number
  /** Tonight as the engine sent it while the game was made: the loading screen does not wait for it again. */
  openingContext?: BroadcastContext | undefined
  /** Only the scenes after this game, from its last whistle on: the Cup night of a final that was simulated (CupNightHost). Always in 3D. */
  cupOnly?: boolean
  /** The way to watch he picked while the game loaded: it starts by itself once the picture is there. */
  pickedMode?: WatchMode | null
  /**
   * Intermission decisions (lines / tactics / goalie / a word to the room).
   * Absent until the watched game is simulated period by period — the
   * intermission then offers nothing, because nothing it offered could change
   * a game that has already been played (render2d/matchday/decisions.ts).
   */
  intermissionDecisions?: IntermissionDecisionPort
}): JSX.Element {
  const { game } = props
  const tries = useMemo(() => shootoutTakes(game.stream), [game])
  const shownDecision = useRef<typeof tries[number] | undefined>(undefined)
  /** The old broadcast this game is shown as (lib/classicLook.ts); null = today's. Settled when the game opens. */
  const [classic] = useState(() => classicTonight(game))
  const [oldK, setOldK] = useState(classic?.strength ?? 0)

  // DOM refs
  const hostRef     = useRef<HTMLDivElement>(null)

  // DEV viewer-truth probe (W1): what the screen DREW, for the Playwright runner.
  // Null unless the main process enabled it — never in a packaged build.
  const probeRef = useRef<ProbeStore | null>(null)
  if (probeRef.current === null && viewerProbeEnabled()) probeRef.current = newProbeStore()

  // Renderer refs
  const rendererRef   = useRef<MatchRenderer | null>(null)
  const renderer3dRef = useRef<Rink3dRenderer | null>(null)

  // Speed-plan ref (updated when mode changes)
  const planRef = useRef<SpeedSegment[]>([])
  // Nudge multiplier layered on top of plan speed
  const nudgeRef = useRef<number>(1)

  // Absolute game clock from last onUpdate
  const gameDurationRef    = useRef<number>(0)
  const lastAbsTRef        = useRef<number>(-1)
  /** W3 S9: a cut (seekFraction) is in progress - its synchronous render must not start another. */
  /** How often he has jumped (bar, skip, clip): the coaches' lines start over from there. */
  const seeksRef = useRef(0)
  const seekingRef         = useRef<boolean>(false)
  const cuttingRef         = useRef<boolean>(false)
  const viewRef            = useRef<MatchView | null>(null)
  const commentaryLinesRef = useRef<CommentaryLine[]>([])
  const lastCommentaryAbsT = useRef<number>(-1)

  // Read head over the stream for the SFX cue map and stoppage chips. Replaces
  // two full-stream scans per rendered frame — see eventCursor.ts and
  // docs/perf/2d-match-cpu-profile.txt.
  //
  // Built LAZILY, not as `useRef(new EventCursor(...))`: this component commits
  // on every renderer tick, and a useRef argument is evaluated on every one of
  // those renders. Indexing a 20k-event stream sixty times a second cost more
  // than the scans it replaced (measured: 70 fps → 32 fps).
  const cursorRef = useRef<EventCursor | null>(null)
  if (cursorRef.current === null) cursorRef.current = new EventCursor(game.stream)

  // Goal banner / replay
  const goalBannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const replayActiveRef    = useRef<boolean>(false)
  const replaySkipRef      = useRef<boolean>(false)
  // The live score/clock at the cut to a replay: the scorebug and scoreboard
  // HOLD it while the replay rewinds the picture (TV never un-scores a goal).
  const heldViewRef        = useRef<MatchView | null>(null)
  // Bumped per replay so a stale timer never ends (or starts) a later one.
  const replaySeqRef       = useRef<number>(0)
  // The replay is scheduled on the GAME clock (W2): starts when the live clock
  // reaches startAt, ends when the replay clock reaches replayEndAt.
  const pendingReplayRef   = useRef<{ goalAbsT: number; startAt: number; clips: ReplayClip[] } | null>(null)
  const replayEndAtRef     = useRef<number>(Infinity)
  const bannerUntilRef     = useRef<number>(Infinity)

  // Where the NEXT renderer build picks the game up. A 2D↔3D switch or the Sim
  // view's "Watch on the ice" keeps the same moment of the same game — the view
  // is a camera choice, not a new match (F-12).
  const resumeRef = useRef<{ absT: number; playing: boolean; mode: PlaybackMode } | null>(
    props.startAtAbsT && props.startAtAbsT > 0 ? { absT: props.startAtAbsT, playing: true, mode: 'full' } : null,
  )

  // Stoppage overlay
  const stoppageTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Fast-forward interstitial (extended/key modes): spin the clock between
  // highlights instead of playing the filler.
  const ffActiveRef = useRef<boolean>(false)
  const ffRafRef    = useRef<number | null>(null)

  // Score tracking for goal detection
  const prevScoreRef = useRef<{ home: number; away: number }>({ home: 0, away: 0 })
  // Track last goal event fired (so banner + horn always match commentary)
  const lastGoalEventRef = useRef<GoalEvent | null>(null)

  // ── React state ──────────────────────────────────────────────────────────────
  const [phase, setPhase]               = useState<Phase>(() => (resumeRef.current ? 'playing' : 'hero'))
  const [view, setView]                 = useState<MatchView | null>(null)
  const [rendererMode, setRendererMode] = useState<'2d' | '3d'>(() => (props.cupOnly ? '3d' : readRendererPref()))
  const [camPreset, setCamPreset]       = useState<CameraPreset>(readMatchCamera)
  const [directorPace, setDirectorPace] = useState<DirectorPace>(readDirectorPace)
  // whose eyes the Director is looking through (the name under the picture)
  const [eyesOf, setEyesOf] = useState<string | null>(null)
  const eyesOfRef = useRef<string | null>(null)
  // whose eyes the helmet camera uses ('' = whoever is near the play)
  const [helmetPlayer, setHelmetPlayer] = useState('')
  const [err, setErr]                   = useState<string | null>(null)
  /** The loading screen, while the 3D match is being made (null = the match is there). */
  const [opening, setOpening]           = useState<{ share: number; step: OpeningStep } | null>(() => (rendererMode === '3d' ? shareNow() : null))

  /** The picture is made and tonight's game is in it. */
  const [ready, setReady]               = useState(false)
  /** Picked on the loading screen; the game starts with it as soon as it can. */
  const [modeAsked, setModeAsked]           = useState<PlaybackMode | null>(props.pickedMode ?? null)

  const [playbackMode, setPlaybackMode] = useState<PlaybackMode>('full')
  const [replayPref, setReplayPref] = useState<ReplayPref>(readReplayPref)
  const replayPrefRef = useRef<ReplayPref>(replayPref)
  replayPrefRef.current = replayPref
  const [nudge, setNudge]               = useState<number>(1)

  // Goal banner: { text, absT } so we can match the exact event
  const [goalBanner, setGoalBanner]     = useState<{ text: string; goalAbsT: number } | null>(null)
  // Whether the instant replay is active
  const [replayActive, setReplayActive] = useState<boolean>(false)

  // Stoppage chip reason
  const [stoppageChip, setStoppageChip] = useState<string | null>(null)

  // Fast-forward interstitial display: the spinning clock label, or null when
  // not fast-forwarding.
  const [ffClock, setFfClock] = useState<string | null>(null)

  // Commentary
  const [visibleLines, setVisibleLines] = useState<CommentaryLine[]>([])

  // ── Match-day layer (Track P) ────────────────────────────────────────────────
  const [intermission, setIntermission] = useState<IntermissionReport | null>(null)
  const [postgame, setPostgame] = useState<PostgameReport | null>(null)
  /** The final score's card: null = up when the game is over (no last look to wait for). */
  const [finalCard, setFinalCard] = useState<boolean | null>(null)
  const postgameDismissedRef = useRef<boolean>(false)
  // Intermissions already shown (by period), so a replay or a rebuild never
  // shows one twice; a scrub back before a break re-arms it.
  const shownBreaksRef = useRef<Set<number>>(new Set())
  // A fast-forward that an intermission interrupted: resume it on Continue.
  const pendingJumpRef = useRef<number | null>(null)
  const [panel, setPanel] = useState<SideTab | 'closed'>(readPanelPref)
  // Dead air (F-8): the standings of the game + the bench's line, while the
  // clock spins to the next highlight.
  const [ffInfo, setFfInfo] = useState<{ stats: MatchStats; line: string } | null>(null)
  // The spinning clock's game time (2 s buckets): the side panel follows it.
  const [ffAbs, setFfAbs] = useState<number | null>(null)

  // Controls
  const [sfxEnabled, setSfxEnabled]             = useState<boolean>(true)

  const client = useContext(SimContext)
  const [presentation, setPresentation] = useState<PresentationSetting>(readPresentation)
  const [bctx, setBctx] = useState<BroadcastContext>(() => props.broadcast ?? fallbackBroadcastContext(game))
  const [liveOverlays, setLiveOverlays] = useState<OverlayCue[]>([])
  const [hostSize, setHostSize] = useState<{ w: number; h: number }>({ w: 900, h: 383 })
  const plan: BroadcastPlan = useMemo(
    () => directBroadcast(game.stream, bctx, { presentation, staged: rendererMode === '3d' }),
    [game, bctx, presentation, rendererMode],
  )
  const planRefB = useRef<BroadcastPlan>(plan)
  planRefB.current = plan
  // The same night directed compact — only its (shorter) OPEN is used, for the
  // Extended / Key Moments modes of the 2D view (openForWatchMode).
  const compactPlan: BroadcastPlan = useMemo(
    () => (presentation === 'full' ? directBroadcast(game.stream, bctx, { presentation: 'compact', staged: rendererMode === '3d' }) : plan),
    [game, bctx, presentation, plan, rendererMode],
  )
  const compactPlanRef = useRef<BroadcastPlan>(compactPlan)
  compactPlanRef.current = compactPlan

  // ── Live story layer: lower-thirds, bench cam, the room, the flow strip ──────
  const [storyOn, setStoryOn] = useState<boolean>(() => readFlag(LS_STORY))
  const [chancePulls, setChancePulls] = useState<boolean>(() => readFlag(LS_CHANCES))
  const [pacing, setPacing] = useState<FramePacing>(readFramePacing)
  const [replayAngles, setReplayAngles] = useState<boolean>(() => readFlag(LS_REPLAY_ANGLES))
  const [periodReelOn, setPeriodReelOn] = useState<boolean>(() => readFlag(LS_PERIOD_REEL))
  const replayAnglesRef = useRef(replayAngles)
  replayAnglesRef.current = replayAngles
  const periodReelRef = useRef(periodReelOn)
  periodReelRef.current = periodReelOn
  const sessionRef = useRef<ReplaySession | null>(null)
  /** The wipe in and out of a replay: `at` is when it started to close on the screen (0 = not drawn yet). */
  const [wipe, setWipe] = useState<{ key: string; side: 'home' | 'away' } | null>(null)
  const wipeRef = useRef<{ key: string; asked: number; at: number } | null>(null)
  const [replayCaption, setReplayCaption] = useState<ReplayCaption | null>(null)
  /** Stoppage replays already shown (by their whistle). */
  const stopDoneRef = useRef<Set<number>>(new Set())
  const stopReplays: StoppageReplay[] = useMemo(() => stoppageReplays(game.stream), [game])
  const stopReplaysRef = useRef(stopReplays)
  stopReplaysRef.current = stopReplays
  /** The crowd follows the night's heat (bucketed so the loop isn't re-tuned every frame). */
  const crowdHeatRef = useRef<number>(-1)
  const storyBeats = useRef(new Map<string, LiveBeat>())
  // whose picture it is, and which lower caption may be up over it (lib/captions.ts)
  const captionDesk = useRef(new CaptionDesk())
  const captionAt = useRef(0)
  const [captionUp, setCaptionUp] = useState<string | null>(null)
  const storyLT = captionUp !== null ? storyBeats.current.get(captionUp) ?? null : null
  const shotKeyRef = useRef('wide')
  const [shotOn, setShotOn] = useState<ShotOn>(WIDE)
  const [benchBeat, setBenchBeat] = useState<LiveBeat | null>(null)
  const storyOnRef = useRef(storyOn)
  storyOnRef.current = storyOn
  const chancePullsRef = useRef(chancePulls)
  chancePullsRef.current = chancePulls
  const storyFiredRef = useRef<Set<string>>(new Set())
  const storyAbsRef = useRef<number>(-1)
  const storyTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([])
  /** While the clock is under this, a pulled big chance plays at 1×. */
  const pullUntilRef = useRef<number>(-Infinity)
  const pulledRef = useRef<Set<number>>(new Set())
  const flow: GameFlow = useMemo(() => {
    const homeIds = new Set(game.homePlayerIds)
    return buildGameFlow(game.stream, (id) => homeIds.has(id))
  }, [game])
  const flowRef = useRef<GameFlow>(flow)
  flowRef.current = flow
  // Story graphics stay clear of the director's own overlays (goal lower
  // thirds, penalty calls, period summaries) — planned once per night.
  const livePlan: LiveStoryPlan = useMemo(
    () => (bctx.liveStory ? planLiveStory(game.stream, bctx.liveStory, { busy: overlayBusy(plan) }) : EMPTY_STORY),
    [game, bctx, plan],
  )
  const livePlanRef = useRef<LiveStoryPlan>(livePlan)
  livePlanRef.current = livePlan
  // Rivalry heat tonight: the crowd's mood and the reel's ranking.
  const gameHeat: GameHeat = useMemo(() => {
    if (bctx.liveStory) return liveHeatOf(game.stream, bctx.liveStory)
    const homeIds = new Set(game.homePlayerIds)
    return computeGameHeat(game.stream, { sideOf: (id) => (homeIds.has(id) ? 'home' : 'away') })
  }, [game, bctx])
  const gameHeatRef = useRef<GameHeat>(gameHeat)
  gameHeatRef.current = gameHeat

  const playoff = bctx.playoff
  // ── The playback bar ─────────────────────────────────────────────────────────
  const marks = useMemo(() => {
    const home = new Set<string>(game.homePlayerIds)
    return playbackMarks(game.stream, (id) => home.has(id))
  }, [game])
  const axis = useMemo(() => new PlaybackAxis(game.stream, playoff ? 1200 : 300), [game, playoff])
  /** The furthest point watched tonight: nothing on the bar is from past it. Kept through a 2D / 3D switch. */
  const furthestRef = useRef<{ game: WatchedGame; t: number }>({ game, t: 0 })
  if (furthestRef.current.game !== game) furthestRef.current = { game, t: 0 }
  const timelineRef = useRef<MatchTimeline | null>(null)
  const kitsRef = useRef({ home: 0, away: 0 })
  type BarPanel = 'camera' | 'settings' | 'events' | 'clip' | 'sound' | 'speed'
  const [barPanel, setBarPanel] = useState<BarPanel | null>(null)
  const openPanel = (k: BarPanel) => (o: boolean): void => setBarPanel((cur) => (o ? k : cur === k ? null : cur))
  const [clip, setClip] = useState<ClipDraft | null>(null)
  const [full, setFull] = useState(false)
  /** The man clicked on the ice (or his name plate), and where. */
  const [picked, setPicked] = useState<{ id: string; x: number; y: number } | null>(null)
  const [pickHeld, setPickHeld] = useState(false)
  /** The camera he left to look through a man's eyes: one click takes him back. */
  const [camBefore, setCamBefore] = useState<CameraPreset>('director')

  // ── SFX: tonight's sound plan (planned once) + the soundscape that plays it ───
  const sfxPlan = useMemo(() => planGameSfx(game.stream, { homeIds: new Set(game.homePlayerIds) }), [game])
  const soundscapeRef = useRef<MatchSoundscape | null>(null)
  // how full and keen the building is tonight (the context comes in before the puck drops)
  const house = useMemo(() => ({ playoff: bctx.playoff, size: houseSize(bctx.home.record, bctx.playoff) }), [bctx])
  const houseRef = useRef(house)
  houseRef.current = house
  useEffect(() => soundscapeRef.current?.setNight(house), [house])
  useEffect(() => {
    soundscapeRef.current = new MatchSoundscape(sfxPlan, (t) => gameHeatAt(gameHeatRef.current, t), sfx, houseRef.current)
    sfx.setPrefs(readMatchAudio())
    void sfx.loadRecorded() // the recorded set when built (npm run build:sfx); else procedural
    const onPrefs = (): void => sfx.setPrefs(readMatchAudio())
    window.addEventListener(MATCH_AUDIO_EVENT, onPrefs)
    // (a paused picture and the final horn stop the viewer's reports; the crowd goes on)
    const going = window.setInterval(() => soundscapeRef.current?.idle(performance.now() / 1000), 80)
    return () => {
      window.clearInterval(going)
      window.removeEventListener(MATCH_AUDIO_EVENT, onPrefs)
      soundscapeRef.current = null
      sfx.stopCrowd()
    }
  }, [sfxPlan])
  const showBroadcastRef = useRef(true)

  /** Put one story beat up for its hold (one per channel; a new one replaces it). */
  const showStoryBeat = useCallback((b: LiveBeat): void => {
    if (!storyOnRef.current) return
    if (b.channel === 'lowerThird') {
      if (!showBroadcastRef.current) return
      storyBeats.current.set(b.id, b)
      captionDesk.current.add(b.id, { players: b.playerId ? [b.playerId] : [] }, b.holdS)
      return
    } else {
      setBenchBeat(b)
      // the 3D bench camera on the man the beat is about (the benched man, the
      // captain rallying): taken at a stoppage only, declined when he is not
      // on the bench to be framed (the card still runs)
      if (b.playerId && b.side && !replayActiveRef.current) {
        shotConsumerOf(rendererRef.current)?.requestShot({
          channel: 'shot', id: `story:${b.kind}:${b.id}`, clock: 'game', at: b.at,
          holdMs: Math.min(3500, b.holdS * 1000), shot: 'benchReaction', side: b.side, playerId: b.playerId,
        })
      }
    }
    storyTimersRef.current.push(setTimeout(() => setBenchBeat((cur) => (cur && cur.id === b.id ? null : cur)), b.holdS * 1000))
  }, [])
  const clearStory = useCallback((): void => {
    for (const t of storyTimersRef.current) clearTimeout(t)
    storyTimersRef.current = []
    storyBeats.current.clear()
    setBenchBeat(null)
    captionDesk.current.clear()
    setCaptionUp(null)
  }, [])
  useEffect(() => clearStory, [clearStory])
  const firedCuesRef = useRef<Set<string>>(new Set())
  const cueTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([])
  const pregameTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** The 3D show's graphics, run by its picture; at its end the game starts. */
  const showDeskRef = useRef<{ desk: ShowDesk; end: () => void } | null>(null)
  const ppWindows = useMemo(() => {
    const homeIds = new Set(game.homePlayerIds)
    return powerPlayWindows(game.stream, (id) => homeIds.has(id))
  }, [game])
  // playback second → game clock: the PP badge runs on the game clock (it held still through a stoppage)
  const ppClockMap = useMemo(() => streamClockMap(game.stream), [game])

  // The match-day fold: one pass over the stream (positions from tonight's
  // broadcast context when it has arrived), folded on demand to any clock.
  const matchIndex: MatchIndex = useMemo(() => {
    const positions: Record<string, string> = {}
    for (const p of Object.values(bctx.players)) positions[p.id] = p.position
    return buildMatchIndex(game, positions)
  }, [game, bctx])
  const matchIndexRef = useRef<MatchIndex>(matchIndex)
  matchIndexRef.current = matchIndex
  // the home starters' portraits (and those of men in their first game), for the scoreboard of the 3D pregame show
  const boardFaces = useRef(new Map<string, HTMLCanvasElement>())
  useEffect(() => {
    const faces = new Map<string, HTMLCanvasElement>()
    boardFaces.current = faces
    const first = game.stream.find((e) => e.type === 'frame'), ids = first?.type === 'frame' ? first.home.map((p) => p.player as string) : []
    const back = new Set(bctx.storylines.filter((s) => s.kind === 'homecoming').map((s) => s.playerId ?? ''))
    for (const id of new Set([...ids, ...bctx.storylines.filter((s) => s.kind === 'debut').map((s) => s.playerId ?? ''), ...back, ...(bctx.numberNight ? [bctx.numberNight.playerId] : [])])) {
      // (the man whose number goes up is on neither side: he is on the board in the home sweater)
      const his = bctx.numberNight?.playerId === id ? bctx.numberNight : null, p = his ? { faceId: his.faceId, side: 'home' as const } : bctx.players[id]
      if (!p?.faceId) continue
      // (a man back in his old building is on its board in its sweater)
      const [colours, identity] = p.side === 'home' || back.has(id) ? [game.homeColors, liveIdentity(game.homeIdentity, game.homeName, game.homeAbbr)] as const : [game.awayColors, liveIdentity(game.awayIdentity, game.awayName, game.awayAbbr)] as const
      // (at the age his 3D head has: `dhm-0423@36`)
      const age = Number(game.playerHeads?.[id]?.split('@')[1]) || undefined
      void getPortrait(p.faceId, age, true).then((q) => q && portraitCanvas(q, sweaterOf(colours, identity), 384)).then((c) => { if (c) faces.set(id, c) }).catch(() => {})
    }
  }, [game, bctx])
  const inks = useMemo(() => sideInks(game.homeColors), [game])
  const abbrs = useMemo(() => ({ home: game.homeAbbr, away: game.awayAbbr }), [game])
  // the helmet camera's picker: every man dressed, by club, in sweater order
  const helmetOptions = useMemo(() => {
    const home = new Set<string>(game.homePlayerIds)
    const men = Object.entries(game.playerNames)
      .map(([id, name]) => ({ id, home: home.has(id), n: game.playerNumbers?.[id], name }))
      .sort((a, b) => (a.n ?? 100) - (b.n ?? 100) || a.name.localeCompare(b.name))
      .map((m) => ({ id: m.id, home: m.home, label: m.n !== undefined ? `${m.n}  ${m.name}` : m.name }))
    return [{ team: game.homeAbbr, men: men.filter((m) => m.home) }, { team: game.awayAbbr, men: men.filter((m) => !m.home) }]
  }, [game])
  const seed = bctx.gameKey || `${game.awayAbbr}@${game.homeAbbr}`
  const seedRef = useRef(seed)
  seedRef.current = seed

  // Sync refs
  nudgeRef.current       = nudge
  replayActiveRef.current = replayActive

  // ── Broadcast: tonight's context from the worker (built before the sim ran) ──
  useEffect(() => {
    if (props.broadcast) { setBctx(props.broadcast); return }
    setBctx(fallbackBroadcastContext(game))
    if (!client) return
    let live = true
    client.getBroadcastContext().then((res) => {
      if (!live || res.type !== 'broadcastContext' || !res.context) return
      const c = res.context
      // Only trust it for THIS game (the worker keeps the last watched one).
      if (c.homeAbbr !== game.homeAbbr || c.awayAbbr !== game.awayAbbr) return
      setBctx(c)
    }).catch(() => undefined)
    return () => { live = false }
  }, [game, client, props.broadcast])

  // Host size, for clamping world-anchored tags inside the frame.
  useEffect(() => {
    const el = hostRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    // (the side panel is wider once the game is on: the picture is refitted, not cropped)
    const ro = new ResizeObserver(() => {
      setHostSize({ w: el.clientWidth, h: el.clientHeight })
      rendererRef.current?.resize()
    })
    ro.observe(el)
    setHostSize({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [])

  /** Put an overlay on screen for its hold time. One graphic per kind at a time
   *  (a new lower third replaces the old); on-ice tags may stack. */
  const showOverlay = useCallback((cue: OverlayCue): void => {
    setLiveOverlays((prev) => [
      ...prev.filter((c) => c.id !== cue.id && (cue.data.kind === 'playerTag' || c.data.kind !== cue.data.kind)),
      cue,
    ])
    // (a call waits for its picture: over the referee, off for a replay, back over the man; taken down by the desk)
    if (cue.data.kind === 'penaltyCall') captionDesk.current.add(cue.id, overlayOwner(cue.data)!, cue.holdMs / 1000, true)
    const t = setTimeout(() => setLiveOverlays((prev) => prev.filter((c) => c.id !== cue.id)), cue.data.kind === 'penaltyCall' ? 30_000 : cue.holdMs)
    cueTimersRef.current.push(t)
  }, [])

  /** Route one director cue to its channel, after its delay. */
  const fireCue = useCallback((cue: PresentationCue): void => {
    const run = (): void => {
      switch (cue.channel) {
        case 'overlay': showOverlay(cue); break
        case 'commentary':
          // Booth lines are text only now (voices removed 2026-12-13): nothing
          // plays them; the viewer-truth probe still records what was called.
          if (probeRef.current && cue.clock === 'game') {
            const c = cue as CommentaryCue
            probeRef.current.cues.push({ wall: performance.now() / 1000, at: c.at, moment: c.moment, text: c.text, ...(c.name ? { playerId: c.name.playerId } : {}) })
          }
          break
        case 'shot': shotConsumerOf(rendererRef.current)?.requestShot(cue); break
        case 'moment':
          shotConsumerOf(rendererRef.current)?.playMoment?.(cue)
          // the building stands up for it
          soundscapeRef.current?.stir(performance.now() / 1000, [{ mood: 'up', amount: 0.5, hold: Math.max(2, cue.holdMs / 1000 - 2), tau: 2.5 }, { mood: 'clap', amount: 0.6, hold: Math.max(2, cue.holdMs / 1000 - 1), tau: 2 }], 'crowd_cheer', 0.8)
          break
      }
    }
    if (cue.delayMs && cue.delayMs > 0) cueTimersRef.current.push(setTimeout(run, cue.delayMs))
    else run()
  }, [showOverlay])

  /** Drop every pending/visible broadcast element (seek, skip, leave). */
  const clearBroadcast = useCallback((): void => {
    for (const t of cueTimersRef.current) clearTimeout(t)
    cueTimersRef.current = []
    if (pregameTimerRef.current) clearTimeout(pregameTimerRef.current)
    pregameTimerRef.current = null
    showDeskRef.current = null
    setLiveOverlays([])
    clearStory()
  }, [clearStory])
  useEffect(() => clearBroadcast, [clearBroadcast])

  // ── Build/rebuild renderer when game or rendererMode changes ─────────────────
  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let disposed = false
    let renderer: MatchRenderer | null = null
    // (the building takes seconds to stand: the men's own heads are read off the disk meanwhile)
    if (rendererMode === '3d') for (const head of Object.values(game.playerHeads ?? {})) void loadManFace(head)

    const homeIds = new Set<string>(game.homePlayerIds)
    const timeline = new MatchTimeline(game.stream, (id) => homeIds.has(id))
    gameDurationRef.current = timeline.duration
    timelineRef.current = timeline

    // Hockey convention: home wears its dark/colour jersey, the away team
    // always wears white. This avoids two similar-coloured teams being hard to
    // tell apart on the ice. If the home club's primary is itself very light,
    // fall back to its secondary (or a default navy) so home stays distinct
    // from the white away side.
    const colors = discColours(game)
    const colors3d = matchColours(game)

    kitsRef.current = { home: colors3d.home as number, away: colors3d.away as number }

    prevScoreRef.current      = { home: 0, away: 0 }
    lastAbsTRef.current       = -1
    cursorRef.current         = new EventCursor(game.stream)
    lastCommentaryAbsT.current = -1
    lastGoalEventRef.current  = null
    storyAbsRef.current       = -1
    storyFiredRef.current     = new Set()
    pullUntilRef.current      = -Infinity
    setGoalBanner(null)
    setReplayActive(false)
    replayActiveRef.current = false
    replaySkipRef.current   = false

    // Build commentary lines
    const namesFn  = (id: string): string => game.playerNames[id] ?? id
    const isHomeFn = (id: string): boolean => homeIds.has(id)
    const lines = generateCommentary(game.stream, namesFn, isHomeFn, {
      home: game.homeAbbr,
      away: game.awayAbbr,
    })
    commentaryLinesRef.current = lines
    setVisibleLines([])

    // Build initial plan (will be rebuilt when mode is chosen)
    planRef.current = planFor(game.stream, 'full')

    if (rendererMode === '3d') setOpening(shareNow())
    const promise =
      rendererMode === '3d'
        ? takePicture(host, colors3d, classic, {
            cancelled: () => disposed,
            onOpening: (share, step) => { if (!disposed) setOpening({ share: share * CREATED, step }) },
          })
        : RinkRenderer.create(host, colors)

    // (the page gets a turn between the big steps, so Leave game and the bar always answer)
    const turn = async (part: number): Promise<boolean> => {
      if (rendererMode === '3d') setOpening({ share: CREATED + (1 - CREATED) * part, step: 'players' })
      await breathe()
      return !disposed
    }
    promise
      .then(async (r) => {
        if (disposed) { r.destroy(); return }
        renderer = r
        rendererRef.current = r

        if (r instanceof Rink3dRenderer) {
          renderer3dRef.current = r
          r.setEventStream(game.stream)
          if (game.after) r.warmAfterShow()
          const probe = probeRef.current
          if (probe) {
            probe.geometry = r.probeGeometry()
            r.setProbeSink((f) => probe.push(f, probeViewerRef.current()))
          }
          // club branding (mod logo pack, else the club's shipped crest; none = league roundel / plain
          // boards): the home logo around the building, both on the video board's matchup
          void Promise.all([clubLogoUrl(game.homeName, game.homeIdentity), clubLogoUrl(game.awayName, game.awayIdentity)]).then(([home, away]) => {
            if (!disposed && (home || away)) void r.setTeamLogos({ home: home ?? null, away: away ?? null })
          })
          // the home club's own history in the rafters (shown only with the arena art)
          const rafters = game.homeRafters
          if (rafters) {
            r.setRafterBanners([
              ...rafters.titles.map((year) => ({ kind: 'title' as const, year: titleYear(year) })),
              // (twelve have room; the one that goes up tonight is always among them)
              ...rafters.retired
                .filter((x, _i, all) => all.length <= 12 || x.number === game.honoured?.number || all.filter((q) => q.number !== game.honoured?.number).indexOf(x) < (game.honoured ? 11 : 12))
                .sort((a, b) => a.number - b.number)
                .map((x) => ({ kind: 'number' as const, number: x.number, name: x.player.trim().split(/\s+/).pop() ?? x.player })),
            ])
          }
          if (game.outdoor?.sky) r.setOutdoor(game.outdoor.sky)
          r.setShowFaces((id) => boardFaces.current.get(id) ?? null)
          r.setDirectorPace(directorPace)
          r.setCamera(camPreset)
          r.setHelmetPlayer(helmetPlayer || null)
        } else {
          renderer3dRef.current = null
        }

        r.onUpdate((v) => {
          setView(v)
          viewRef.current = v
          const show = showDeskRef.current
          if (show) {
            const s = renderer3dRef.current?.showClock ?? null
            if (s === null) show.end()
            else {
              soundscapeRef.current?.showAt(s, performance.now() / 1000)
              const now = show.desk.step(s)
              for (const c of now.due) fireCue(c)
              if (now.changed) setLiveOverlays(now.card ? [now.card] : [])
            }
          }
          if (!replayActiveRef.current) furthestRef.current.t = Math.max(furthestRef.current.t, Math.min(1, v.progress) * gameDurationRef.current)
          const shot = replayActiveRef.current ? { kind: 'replay' as const, untilS: 0 } : renderer3dRef.current?.shotNow() ?? WIDE
          const key = `${shot.kind}:${'who' in shot ? shot.who ?? '' : ''}`
          if (key !== shotKeyRef.current) {
            shotKeyRef.current = key
            setShotOn(shot)
          }
          const now = performance.now()
          const up = captionDesk.current.step((now - captionAt.current) / 1000, shot)
          captionAt.current = now
          setCaptionUp(up)
          const d = renderer3dRef.current?.directorNow()
          const eyes = d?.cam === 'helmet' ? (d.who ?? null) : null
          if (eyes !== eyesOfRef.current) {
            eyesOfRef.current = eyes
            setEyesOf(eyes)
          }
          _onUpdate(v)
        })
        // Build player labels: last name, sweater number and handedness (both additive on
        // the watched game: absent on older callers; a man with no number gets the
        // renderer's stand-in)
        const playerLabels: PlayerLabels = {}
        const hands = game.playerHands
        const numbers = game.playerNumbers
        const behind = new Map((['home', 'away'] as const).flatMap((side) => (game.coaches?.[side] ?? []).flatMap((m, seat) => (m ? [[m.id, { name: m.name, coach: { side, seat, ...(m.age !== undefined ? { age: m.age } : {}), ...(m.picturedAt !== undefined ? { picturedAt: m.picturedAt } : {}) } }] as const] : []))))
        for (const [id, fullName] of [...Object.entries(game.playerNames), ...(game.honoured ? [[game.honoured.id, game.honoured.name] as const] : []), ...[...behind].map(([id, m]) => [id, m.name] as const)]) {
          const parts = fullName.trim().split(/\s+/)
          const hand = hands?.[id]
          const num = numbers?.[id]
          const skinTone = game.playerSkinTones?.[id]
          const size = game.playerSizes?.[id]
          playerLabels[id] = { ...(skinTone !== undefined ? { skinTone } : {}), lastName: parts[parts.length - 1] ?? fullName, ...(num !== undefined ? { number: num } : {}), ...(game.playerLetters?.[id] ? { letter: game.playerLetters[id] } : {}), ...(game.playerHeads?.[id] ? { head: game.playerHeads[id] } : {}), ...(game.playerLooks?.[id] ? { look: game.playerLooks[id] } : {}), ...(game.playerMarks?.[id] ? { marks: game.playerMarks[id] } : {}), ...(hand ? { handedness: hand } : {}), ...(size ? { heightCm: size[0], weightKg: size[1] } : {}), ...(game.playerBuilds?.[id] ? { build: game.playerBuilds[id] } : {}), ...(behind.has(id) ? { coach: behind.get(id)!.coach } : {}) }
        }
        // Start paused at live speed (1×); will play when user picks a mode
        if (!(await turn(0))) return
        if (r instanceof Rink3dRenderer) {
          r.readAhead(timeline)
          if (!(await turn(0.15))) return
        }
        r.load(timeline, r instanceof Rink3dRenderer ? colors3d : colors, playerLabels)
        r.setSpeed(1)
        if (!(await turn(0.6))) return
        // (tonight's show is worked out while the viewer still chooses how to watch)
        if (r instanceof Rink3dRenderer && !resumeRef.current) {
          const show = planRefB.current.show // (the same one whichever way it is watched)
          if (show) r.foreseePregame(showTerms(show))
        }

        // Resume where the previous view left off (renderer switch / Sim view).
        const resume = resumeRef.current
        resumeRef.current = null
        if (resume && timeline.duration > 0) {
          const dur = timeline.duration
          const at = Math.max(0, Math.min(resume.absT, dur))
          pendingModeRef.current = resume.mode
          planRef.current = planFor(game.stream, resume.mode)
          setPlaybackMode(resume.mode)
          r.seekFraction(at / dur)
          // Everything up to here has already happened: no goal banner for the
          // goals already on the board, no cues re-fired, the ticker backfilled.
          prevScoreRef.current = timeline.scoreAt(at)
          for (const c of planRefB.current.game) if (c.at <= at) firedCuesRef.current.add(c.id)
          for (const b of matchIndexRef.current.intermissions) if (b.absT <= at) shownBreaksRef.current.add(b.period)
          lastCommentaryAbsT.current = at
          lastAbsTRef.current = at
          storyAbsRef.current = at
          for (const b of livePlanRef.current.beats) if (b.at <= at) storyFiredRef.current.add(b.id)
          cursorRef.current?.seek(at)
          setVisibleLines(lines.filter((l) => l.absT <= at).slice(-FEED_KEEP))
          r.setSpeed(currentSpeed(planRef.current, at) * nudgeRef.current)
          if (resume.playing) r.play()
          setPhase('playing')
        }

        requestAnimationFrame(() => {
          if (!disposed) r.resize()
          // Stay paused until user picks a mode in the hero overlay
        })
        await turn(1)
        if (!disposed) { if (!props.cupOnly) setOpening(null); setReady(true) }
      })
      .catch((e: unknown) => {
        if (disposed) return
        setOpening(null)
        const msg = e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e)
        console.error('Renderer failed:', e)
        setErr(msg)
      })

    const onResize = (): void => rendererRef.current?.resize()
    window.addEventListener('resize', onResize)

    return () => {
      disposed = true
      setReady(false)
      window.removeEventListener('resize', onResize)
      renderer?.destroy()
      rendererRef.current    = null
      renderer3dRef.current  = null
      clearBroadcast()
      firedCuesRef.current = new Set()
      sfx.dispose()
      if (goalBannerTimerRef.current)  clearTimeout(goalBannerTimerRef.current)
      if (stoppageTimerRef.current)    clearTimeout(stoppageTimerRef.current)
      if (ffRafRef.current !== null)   cancelAnimationFrame(ffRafRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, rendererMode])

  // ── Per-frame update (called from onUpdate) ──────────────────────────────────
  // Wrapped in useCallback so the stable reference is captured by the renderer
  // subscription. We read from refs rather than closed-over state to avoid
  // stale captures.
  const _onUpdate = useCallback((v: MatchView): void => {
    const dur = gameDurationRef.current
    if (dur <= 0 || !v.playing || afterRef.current === 'on') return

    // (a seek draws one frame where it lands: nothing in it has just happened)
    if (seekingRef.current) return

    const currentAbsT = v.progress * dur

    // ── Goal → replay schedule, on the game clock ───────────────────────────────
    if (replayActiveRef.current && sessionRef.current) {
      const c = sessionRef.current.clips[sessionRef.current.i]
      if (c) rendererRef.current?.setSpeed(replaySpeedAt(c, currentAbsT))
    }
    if (replayActiveRef.current && currentAbsT >= replayEndAtRef.current) {
      const s = sessionRef.current
      if (s && s.kind !== 'reel' && s.i + 1 >= s.clips.length && !_wiped(`out${replaySeqRef.current}`, s.clips[s.i])) return
      _nextClip()
      return
    }
    const lastTry = tries.at(-1)
    if (lastTry && currentAbsT >= lastTry.impact + 1.5 && currentAbsT < dur - .2 &&
      !seekingRef.current && !ffActiveRef.current && !replaySkipRef.current && !replayActiveRef.current &&
      shownDecision.current !== lastTry && replaysOn(replayPrefRef.current, pendingModeRef.current)) {
      const { impact, end } = lastTry
      shownDecision.current = lastTry
      _startSession({ kind: 'stoppage', i: 0, clips: [{
        from: impact - 2.6, to: impact + .8, speed: .55, angle: 'behindNet', at: impact,
        releaseAt: end.releasePlayT, net: end.attack, side: end.from.y < 0 ? -1 : 1,
        kind: end.made ? 'goal' : end.result === 'saved' ? 'bigSave' : 'chance',
        angleLabel: t('so.round', { n: end.round }), who: [end.shooter], tag: 'SO', period: end.period, t: end.t,
      }] })
      return
    }
    const pending = pendingReplayRef.current
    if (pending && replaySkipRef.current && !replayActiveRef.current && currentAbsT >= pending.startAt) {
      if (!_wiped(`in${pending.goalAbsT}`, pending.clips[0])) return
      _startReplay(pending.clips)
      return
    }
    // A big save or a big hit, once, at the whistle after it (never in live play).
    if (!replayActiveRef.current && !replaySkipRef.current && !ffActiveRef.current && replaysOn(replayPrefRef.current, pendingModeRef.current)) {
      const soon = stopReplaysRef.current.find((x) => !stopDoneRef.current.has(x.whistleAt) && x.startAt > currentAbsT && x.startAt - currentAbsT < REPLAY_AHEAD_S)
      if (soon) renderer3dRef.current?.foreseeReplay(soon.clip.at, _replayTerms(soon.clip))
      const sr = stopReplaysRef.current.find((x) => !stopDoneRef.current.has(x.whistleAt) && currentAbsT >= x.startAt && currentAbsT - x.startAt < 2.5)
      if (sr) {
        if (!_wiped(`in${sr.whistleAt}`, sr.clip)) return
        stopDoneRef.current.add(sr.whistleAt)
        _startSession({ kind: 'stoppage', clips: [sr.clip], i: 0 })
        return
      }
    }
    if (currentAbsT >= bannerUntilRef.current) {
      bannerUntilRef.current = Infinity
      setGoalBanner(null)
    }

    // ── Commentary ticker ─────────────────────────────────────────────────────
    // Silent during an instant replay — we don't re-narrate the goal's lead-up
    // as it re-crosses the same events. (Resync happens in _endReplay.)
    if (!replayActiveRef.current) {
      const lines = commentaryLinesRef.current
      const lastCmt = lastCommentaryAbsT.current
      if (currentAbsT < lastCmt - 1) {
        // Seek backwards — backfill
        setVisibleLines(lines.filter((l) => l.absT <= currentAbsT).slice(-FEED_KEEP))
        lastCommentaryAbsT.current = currentAbsT
      } else {
        const newLines = lines.filter((l) => l.absT > lastCmt && l.absT <= currentAbsT)
        if (newLines.length > 0) {
          // The ticker is TEXT only.
          setVisibleLines((prev) => [...prev, ...newLines].slice(-FEED_KEEP))
        }
        lastCommentaryAbsT.current = currentAbsT
      }
    }

    // ── Broadcast cues crossed this frame ─────────────────────────────────────
    // Only on continuous playback: a seek / fast-forward / replay jump passes
    // cues without firing them, and a cue fires at most once.
    {
      const prevAbs = lastAbsTRef.current
      const continuous = prevAbs < 0 || (currentAbsT >= prevAbs && currentAbsT - prevAbs <= CUE_JUMP_S)
      if (continuous && !replayActiveRef.current && !ffActiveRef.current) {
        const lower = prevAbs < 0 ? -1 : prevAbs
        const fired = firedCuesRef.current
        for (const cue of planRefB.current.game) {
          if (cue.at > currentAbsT) break
          if (cue.at <= lower || fired.has(cue.id)) continue
          fired.add(cue.id)
          fireCue(cue)
        }
      }
    }

    // A cut or a replay that hands back inside the wait for a draw: the plate with both lines comes up for what is left.
    if (!replayActiveRef.current && !ffActiveRef.current) {
      const c = planRefB.current.game.find((q) => q.channel === 'overlay' && q.data.kind === 'faceoffLines' && q.at < currentAbsT
        && q.at + q.holdMs / 1000 - currentAbsT > 1.5 && !firedCuesRef.current.has(q.id))
      if (c?.channel === 'overlay') {
        firedCuesRef.current.add(c.id)
        fireCue({ ...c, holdMs: c.holdMs - (currentAbsT - c.at) * 1000 })
      }
    }

    // ── Live story beats crossed this frame ───────────────────────────────────
    // Own read head, so a cut / fast-forward shows up as a jump: the beats it
    // passed are spent, and the freshest one is caught up on landing (a bench
    // vignette about the goal we cut to is still worth seeing).
    if (!replayActiveRef.current && !ffActiveRef.current) {
      const prev = storyAbsRef.current
      storyAbsRef.current = currentAbsT
      const beats = livePlanRef.current.beats
      const fired = storyFiredRef.current
      if (prev >= 0 && currentAbsT < prev - 1) {
        for (const b of beats) if (b.at > currentAbsT) fired.delete(b.id)
      } else {
        const jumped = prev >= 0 && currentAbsT - prev > CUE_JUMP_S
        let catchUp: LiveBeat | null = null
        for (const b of beats) {
          if (b.at > currentAbsT) break
          if (b.at <= prev || fired.has(b.id)) continue
          fired.add(b.id)
          if (!jumped) showStoryBeat(b)
          else if (currentAbsT - b.at <= (b.channel === 'bench' ? STORY_CATCHUP_BENCH_S : STORY_CATCHUP_LT_S)) catchUp = b
        }
        if (catchUp) showStoryBeat(catchUp)
      }
    }

    // ── SFX cue map (the sound plan) + stoppage chip ─────────────────────────
    // The soundscape fires the planned cues crossed in continuous live play only
    // (a seek / fast-forward / replay passes them silently) and sets the crowd's
    // level from heat, score and clock. Stoppage chips still read the cursor.
    soundscapeRef.current?.update(
      currentAbsT, performance.now() / 1000, v,
      !replayActiveRef.current && !ffActiveRef.current, renderer3dRef.current !== null,
    )
    let crossedWhistle: StoppageReason | undefined
    let crossedInjury = false
    for (const { ev } of cursorRef.current?.advance(currentAbsT) ?? []) {
      if (ev.type === 'whistle') { crossedWhistle = ev.reason ?? 'other'; crossedInjury = ev.detail === 'injury' }
    }

    // ── The crowd's mood follows the night's heat (the 3D stands) ─────────────
    if (!replayActiveRef.current) {
      const h = gameHeatAt(gameHeatRef.current, currentAbsT)
      const bucket = Math.round(h * 20) / 20
      if (bucket !== crowdHeatRef.current) {
        crowdHeatRef.current = bucket
        renderer3dRef.current?.setCrowdHeat(bucket)
      }
    }

    // ── Goal detection (score change) ─────────────────────────────────────────
    const prev = prevScoreRef.current
    const homeScored = v.homeScore > prev.home
    const awayScored = v.awayScore > prev.away
    if (homeScored || awayScored) {
      // Find the exact goal event that fired — search backward from currentAbsT
      const goalEv = cursorRef.current ? findGoalEventAt(cursorRef.current, currentAbsT, 3) : null
      if (goalEv && goalEv !== lastGoalEventRef.current) {
        lastGoalEventRef.current = goalEv
        const scorerName = game.playerNames[goalEv.scorer] ?? goalEv.scorer
        const bannerText = `GOAL — ${scorerName}!`

        // The horn + roar (home goals) or the groan (away) are in the sound plan.

        // Banner stays up through the celebration (+ the replay, when replays
        // are on). With the broadcast package on, the on-ice tag + lower third
        // ARE the goal graphics and this banner isn't drawn.
        setGoalBanner({ text: bannerText, goalAbsT: currentAbsT })
        probeRef.current?.goals.push({ wall: performance.now() / 1000, goalAbsT: currentAbsT })
        if (goalBannerTimerRef.current) clearTimeout(goalBannerTimerRef.current)
        const wantReplay = !replaySkipRef.current && replaysOn(replayPrefRef.current, pendingModeRef.current)
        // ONE CLOCK (W2, VT5/VT6): everything after a goal is scheduled on the
        // GAME clock — the on-ice goal sequence (rink3dRenderer GOAL_SEQ:
        // celebration → bench → crowd) plays out at 1×, then the replay cuts
        // in, re-plays the build-up THROUGH the puck crossing the line, and
        // hands back. No wall-clock timers (they cut the bench shot and ended
        // the replay ~3 s before the goal).
        if (wantReplay) {
          replaySkipRef.current = true
          ++replaySeqRef.current
          const clips = _goalClips(currentAbsT)
          pendingReplayRef.current = { goalAbsT: currentAbsT, startAt: currentAbsT + _celebrationS(currentAbsT), clips }
          for (const c of clips) renderer3dRef.current?.foreseeReplay(c.at, _replayTerms(c))
        } else if (!replaySkipRef.current) {
          bannerUntilRef.current = currentAbsT + REPLAY_AFTER_S
        }
      }
      prevScoreRef.current = { home: v.homeScore, away: v.awayScore }
    }

    // ── Stoppage overlay ──────────────────────────────────────────────────────
    if (crossedWhistle && crossedWhistle !== 'goal') {
      let label: string
      switch (crossedWhistle) {
        case 'offside':      label = 'OFFSIDE';      break
        case 'icing':        label = 'ICING';        break
        case 'goalieFreeze': label = 'PUCK FROZEN';  break
        case 'penalty':      label = 'PENALTY';      break
        default:             label = crossedInjury ? 'INJURY' : 'STOPPED';
      }
      setStoppageChip(label)
      if (stoppageTimerRef.current) clearTimeout(stoppageTimerRef.current)
      stoppageTimerRef.current = setTimeout(() => setStoppageChip(null), 1800)
    }

    // ── Intermission: the game stops at the end of a period (F-3) ─────────────
    // Held while a goal replay is pending or running — it shows once the
    // replay hands back to the live moment (which is past the horn).
    if (!replayActiveRef.current && !replaySkipRef.current && !ffActiveRef.current) {
      const brk = matchIndexRef.current.intermissions.find(
        (b) => b.absT - HORN_ARM_S <= currentAbsT && !shownBreaksRef.current.has(b.period),
      )
      // (played up to the horn, not jumped to it: a last look at the men on their way to the benches, then the wipe)
      const look = brk && lastAbsTRef.current >= brk.absT - 2 ? renderer3dRef.current?.hornLook(brk.absT) ?? null : null
      if (brk && (look !== null ? look.s >= look.endS : brk.absT <= currentAbsT)) {
        if (look !== null && periodReelRef.current && !_wiped(`horn${brk.period}`, undefined)) return
        renderer3dRef.current?.endHornLook()
        _enterIntermission(brk.period, null)
        lastAbsTRef.current = currentAbsT
        return
      }
    }

    // ── The end of the game: the beaten goalie, the winners round theirs, then the final screen ──
    if (!replayActiveRef.current && !ffActiveRef.current && currentAbsT >= dur - HORN_ARM_S && lastAbsTRef.current >= dur - 2) {
      const look = renderer3dRef.current?.hornLook(dur) ?? null
      if (look !== null) setFinalCard(!look.goal && look.s >= look.endS - FINAL_CARD_S)
      // (a goal that won it has its replay first)
      if (look !== null && look.s >= look.endS && !replaySkipRef.current) renderer3dRef.current?.overAfterHorn()
    }

    // ── Playback speed from plan / fast-forward between highlights ─────────────
    if (!replayActiveRef.current && !ffActiveRef.current && currentAbsT < pullUntilRef.current) {
      // A big chance pulled into the cut plays at 1× until its tail.
      rendererRef.current?.setSpeed(nudgeRef.current)
    } else if (!replayActiveRef.current && !ffActiveRef.current) {
      if (pullUntilRef.current > -Infinity) {
        pullUntilRef.current = -Infinity
      }
      // In extended/key modes, when we reach dead air between highlights we
      // DON'T play it — we fast-forward the clock and cut into the next one.
      const jump0 = nextActiveJump(planRef.current, currentAbsT)
      // (W3 S9: a jump to where we already are - the seek landed a hair short - is no jump: play on)
      const jump = jump0 && jump0.jumpToAbsT - currentAbsT > 0.1 ? jump0 : null
      const waiting = pendingReplayRef.current
      if (jump && waiting && replaySkipRef.current && jump.jumpToAbsT > waiting.startAt) {
        // The dead tape after a goal ends in its replay: wipe from this picture, not from the one past the cut.
        waiting.startAt = currentAbsT
      } else if (jump && renderer3dRef.current?.tributeUp) {
        // The tribute video is on the scoreboard: the break is played while it runs, then the cut.
        rendererRef.current?.setSpeed(nudgeRef.current)
      } else if (jump && pendingModeRef.current === 'full') {
        // Full mode: a stoppage is a CUT (the broadcast cuts to the dot), not
        // a fast-forward — live hockey is never shown above 1× (W2).
        _cutTo(jump.jumpToAbsT)
      } else if (jump) {
        _startFastForward(jump.jumpToAbsT)
      } else {
        const planSpd = currentSpeed(planRef.current, currentAbsT)
        rendererRef.current?.setSpeed(planSpd * nudgeRef.current)
      }
    }

    lastAbsTRef.current = currentAbsT
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game])

  /**
   * Fast-forward the game clock from the current position to `toAbsT` without
   * rendering the filler play. Pauses the renderer, spins an on-screen clock
   * for ~0.9s, then cuts into the highlight at its plan speed.
   */
  function _startFastForward(toAbsT: number): void {
    const dur = gameDurationRef.current
    const v = viewRef.current
    if (!v || dur <= 0) return
    const fromAbsT = v.progress * dur
    if (toAbsT <= fromAbsT + 0.5) return // nothing meaningful to skip

    // An intermission inside the gap comes first; the jump resumes after it.
    const brk = matchIndexRef.current.intermissions.find(
      (b) => b.absT > fromAbsT && b.absT <= toAbsT && !shownBreaksRef.current.has(b.period),
    )
    if (brk) {
      _enterIntermission(brk.period, toAbsT)
      return
    }

    // A big chance the cut would skip: with the setting on, the fast-forward
    // stops short of it and plays it at 1× with no caption (naming it would spoil it), then
    // carries on to the next highlight (no button — play just advances).
    if (chancePullsRef.current && pulledRef.current.size < CHANCE_PULLS_MAX) {
      const segs = planRef.current
      const shown = (t: number): boolean => segs.some((s) => s.fromAbsT <= t && t < s.toAbsT && s.speed < SKIP_SPEED)
      const best = chancesBetween(flowRef.current, fromAbsT + 0.5, toAbsT - 0.5)
        .filter((c) => !shown(c.absT) && !pulledRef.current.has(c.absT))
        .sort((a, b) => b.danger - a.danger)[0]
      if (best) {
        pulledRef.current.add(best.absT)
        pullUntilRef.current = best.absT + CHANCE_TAIL_S
        const startAt = best.absT - CHANCE_LEAD_S
        if (startAt <= fromAbsT + 0.5) {
          rendererRef.current?.setSpeed(nudgeRef.current)
          return
        }
        toAbsT = startAt
      }
    }

    ffActiveRef.current = true
    rendererRef.current?.pause()

    // Dead air carries information (F-8): where the game stands at the next
    // highlight and one line from the bench. Long gaps hold long enough to read.
    const longGap = toAbsT - fromAbsT >= FF_READ_MIN_GAP_S
    {
      const idx = matchIndexRef.current
      const stats = computeMatchStats(idx, toAbsT)
      const ours = idx.userSide === 'home' ? stats.home : stats.away
      const theirs = idx.userSide === 'home' ? stats.away : stats.home
      const line = assistantLiveLine({
        game: stats, us: ours, them: theirs, userSide: idx.userSide, ratings: rateMatch(stats),
        scope: 'game', period: stats.period, seed: seedRef.current,
      })
      setFfInfo({ stats, line })
    }
    const SPIN_MS = FF_SPIN_MS
    const TOTAL_MS = longGap ? FF_READ_MS : FF_SPIN_MS
    const lines = commentaryLinesRef.current
    let shownCount = -1
    let startTs: number | null = null
    const step = (ts: number): void => {
      if (startTs === null) startTs = ts
      const t = Math.min(1, (ts - startTs) / SPIN_MS)
      // ease-out so the clock decelerates into the highlight
      const eased = 1 - (1 - t) * (1 - t)
      const cur = fromAbsT + (toAbsT - fromAbsT) * eased
      // The timeline's own clock: the agent engine's playback time counts the
      // stoppages, so periods run longer than 1200 s and a fixed 20-minute
      // split read "OT" in the first period (Max 2026-12-20).
      const tl = timelineRef.current
      if (tl) {
        const c = tl.displayClockAt(cur)
        const label = c.period <= 3 ? `P${c.period}` : c.period === 4 ? 'OT' : `${c.period - 3}OT`
        setFfClock(`${label} ${c.text}`)
      } else setFfClock(_absToClock(cur))
      setFfAbs(Math.floor(cur / 2) * 2)
      furthestRef.current.t = Math.max(furthestRef.current.t, cur)
      // The ticker keeps up with the spinning clock instead of freezing.
      let n = 0
      while (n < lines.length && lines[n]!.absT <= cur) n++
      if (n !== shownCount) {
        shownCount = n
        setVisibleLines(lines.slice(Math.max(0, n - FEED_KEEP), n))
      }
      if (ts - startTs < TOTAL_MS) {
        ffRafRef.current = requestAnimationFrame(step)
        return
      }
      // Cut into the highlight
      ffRafRef.current = null
      const r = rendererRef.current
      if (r) {
        r.seekFraction(toAbsT / dur)
        const planSpd = toAbsT < pullUntilRef.current ? 1 : currentSpeed(planRef.current, toAbsT)
        r.setSpeed(planSpd * nudgeRef.current)
        r.play()
      }
      lastCommentaryAbsT.current = toAbsT
      lastAbsTRef.current        = toAbsT
      cursorRef.current?.seek(toAbsT)
      setVisibleLines(commentaryLinesRef.current.filter((l) => l.absT <= toAbsT).slice(-FEED_KEEP))
      ffActiveRef.current = false
      setFfClock(null)
      setFfInfo(null)
      setFfAbs(null)
    }
    ffRafRef.current = requestAnimationFrame(step)
  }

  /** An instant cut forward (full mode's dead time): no spin, no overlay. */
  function _cutTo(toAbsT: number): void {
    const r = rendererRef.current
    const dur = gameDurationRef.current
    if (!r || dur <= 0) return
    // W3 S9 (the exit-period reel): seekFraction renders synchronously and its
    // listener can ask for the same cut again (the seek lands a hair short of
    // the target, still inside the skipped stoppage) - a re-entrant cut is a
    // stack overflow that froze playback. One cut at a time.
    if (cuttingRef.current) return
    cuttingRef.current = true
    try {
      r.seekFraction(toAbsT / dur)
    } finally {
      cuttingRef.current = false
    }
    r.setSpeed(currentSpeed(planRef.current, toAbsT) * nudgeRef.current)
    lastCommentaryAbsT.current = toAbsT
    lastAbsTRef.current = toAbsT
    cursorRef.current?.seek(toAbsT)
  }

  /**
   * Stop at the end of a period: the period's highlight reel first (when it
   * is on and the period had moments worth it), then the intermission.
   */
  function _enterIntermission(period: number, resumeJumpTo: number | null): void {
    shownBreaksRef.current.add(period)
    if (periodReelRef.current && rendererRef.current && gameDurationRef.current > 0) {
      const heat = gameHeatRef.current
      const heated = new Set(heat.incidents.filter((x) => x.kind !== 'chirp').map((x) => pairKey(x.by, x.on)))
      const story = new Set(livePlanRef.current.beats.filter((b) => b.playerId).map((b) => b.playerId!))
      const clips = periodReel(game.stream, period, {
        chances: flowRef.current.chances.map((c) => ({ absT: c.absT, period: c.period, t: c.t, playerId: c.playerId, label: c.label, danger: c.danger })),
        // the story layer and the night's bad blood lift a moment
        boost: (ids: readonly string[], _kind: ReplayKind): number => {
          let b = ids.some((id) => story.has(id)) ? 0.4 : 0
          if (ids.length >= 2 && heated.has(pairKey(ids[0]!, ids[1]!))) b += 0.5
          return b
        },
      })
      if (clips.length > 0) {
        clearBroadcast()
        setStoppageChip(null)
        _startSession({ kind: 'reel', clips, i: 0, period, resumeJumpTo })
        return
      }
    }
    _showIntermission(period, resumeJumpTo)
  }

  /** Pause, and put the intermission up. */
  function _showIntermission(period: number, resumeJumpTo: number | null): void {
    pendingJumpRef.current = resumeJumpTo
    rendererRef.current?.pause()
    clearBroadcast()
    setStoppageChip(null)
    setIntermission(buildIntermission(matchIndexRef.current, period, seedRef.current))
    setPhase('intermission')
  }

  /** Continue: back to the ice for the next period (or the interrupted jump). */
  function continueFromIntermission(): void {
    setIntermission(null)
    setPhase('playing')
    const jump = pendingJumpRef.current
    pendingJumpRef.current = null
    if (jump !== null) {
      _startFastForward(jump)
      return
    }
    const v = viewRef.current
    const dur = gameDurationRef.current
    if (v && dur > 0) {
      // (on to the men set for the draw: from the horn's place the wide camera would sweep over empty ice to them)
      const at = Math.min(dur, v.progress * dur + 0.3)
      rendererRef.current?.seekFraction(at / dur)
      lastAbsTRef.current = at
      cursorRef.current?.seek(at)
      rendererRef.current?.setSpeed(currentSpeed(planRef.current, at) * nudgeRef.current)
    }
    rendererRef.current?.play()
  }

  /** True once the wipe `key` covers the whole picture (the first call starts it): the jump is made under it. */
  function _wiped(key: string, clip: ReplayClip | undefined): boolean {
    const now = performance.now()
    let w = wipeRef.current
    if (!w || w.key !== key) {
      w = wipeRef.current = { key, asked: now, at: 0 }
      setWipe({ key, side: clip?.who[0] && !game.homePlayerIds.includes(clip.who[0]) ? 'away' : 'home' })
    }
    // (a page too busy to draw it within half a second goes on without)
    return w.at > 0 ? now - w.at >= WIPE_COVER_MS : now - w.asked > 500
  }

  /** A goal worth a second look (and the longer celebration before it). */
  function _isBig(goalAbsT: number): boolean {
    return bigGoals(game.stream, (id) => game.homePlayerIds.includes(id)).some((t) => Math.abs(t - goalAbsT) < 3)
  }

  /** How long the celebration plays before the replay: the scorer or the goalie close, then in; a big goal gets the next shot too, and a ride along the bench is always seen out. */
  function _celebrationS(goalAbsT: number): number {
    const ride = renderer3dRef.current?.rideEndAfter(goalAbsT)
    return ride ? Math.max(GOAL_SHOWN.big, ride - goalAbsT) : _isBig(goalAbsT) ? GOAL_SHOWN.big : GOAL_SHOWN.plain
  }

  /** Cut to the instant replay: hold the live score, rewind to the build-up (then the extra angles). */
  function _startReplay(clips: ReplayClip[]): void {
    pendingReplayRef.current = null
    _startSession({ kind: 'goal', clips, i: 0 })
  }
  function _goalClips(goalAbsT: number): ReplayClip[] {
    return goalReplayPackage(game.stream, goalAbsT, { extraAngles: replayAnglesRef.current && _isBig(goalAbsT), high: goalFromEnd(game.stream, goalAbsT) }).slice(0, 2)
  }

  /** Hold the live moment and play the session's first clip. */
  function _startSession(session: ReplaySession): void {
    const r = rendererRef.current
    const dur = gameDurationRef.current
    if (!r || dur <= 0 || session.clips.length === 0) {
      sessionRef.current = session
      _endReplay()
      return
    }
    sessionRef.current = session
    // keep the held moment across a session that follows straight on from another
    if (!replayActiveRef.current) heldViewRef.current = viewRef.current
    replaySkipRef.current = true
    renderer3dRef.current?.setBoardHold(true)
    setReplayActive(true)
    replayActiveRef.current = true
    _playClip()
  }

  /** What the replay camera is told of a clip (the same words when it is worked out ahead). */
  function _replayTerms(clip: ReplayClip): Parameters<Rink3dRenderer['foreseeReplay']>[1] {
    return clip.angle === 'auto'
      ? { from: clip.from, ...(clip.fromEnd ? { fromEnd: true } : {}) } // (the build-up, then behind the net through the shot and into the net, without a stop)
      : { mode: clip.angle, net: clip.net, side: clip.side, ...(clip.subject ? { subject: clip.subject } : {}), ...(clip.by ? { by: clip.by } : {}) }
  }

  function _playClip(): void {
    const s = sessionRef.current
    const r = rendererRef.current
    const dur = gameDurationRef.current
    const clip = s?.clips[s.i]
    if (!s || !clip || !r || dur <= 0) { _endReplay(); return }
    // W3 S7 camera: 'auto' = end-zone high then behind the net; the package's
    // extra angles, a save from behind the net, a hit tight on the man hit
    const keep = renderer3dRef.current?.setReplay(clip.at, _replayTerms(clip))
    const from = Math.max(clip.from, keep?.from ?? 0)
    replayEndAtRef.current = Math.min(clip.to, keep?.to ?? clip.to)
    r.seekFraction(Math.max(0, from) / dur)
    r.setSpeed(replaySpeedAt(clip, from))
    r.play()
    setReplayCaption({ session: s.kind, clip, i: s.i, n: s.clips.length, ...(s.period !== undefined ? { period: s.period } : {}) })
  }

  /** The clip ran its window: the next angle / moment, or back to the game. */
  function _nextClip(): void {
    const s = sessionRef.current
    if (s && s.i + 1 < s.clips.length) {
      s.i++
      _playClip()
      return
    }
    _endReplay()
  }

  function _endReplay(): void {
    const session = sessionRef.current
    sessionRef.current = null
    setReplayCaption(null)
    replaySeqRef.current++
    replaySkipRef.current = false
    pendingReplayRef.current = null
    replayEndAtRef.current = Infinity
    // Back to the LIVE moment the replay cut away from. (It used to resume
    // wherever the replay had got to — a few seconds before the goal — so the
    // goal played a third time, under a score that had dropped back a goal.)
    const held = replayActiveRef.current ? heldViewRef.current : null
    // (after a goal the rest of the milling about is not shown: the wipe opens on the cut to the draw)
    const heldAt = (held?.progress ?? 0) * gameDurationRef.current
    const dead = held && session?.kind === 'goal' ? planRef.current.find((q) => q.speed > 5 && q.fromAbsT > heldAt && q.fromAbsT < heldAt + 7) : undefined
    const live = held && dead ? { ...held, progress: (dead.fromAbsT + 0.02) / gameDurationRef.current } : held
    heldViewRef.current = null
    renderer3dRef.current?.setBoardHold(false)
    renderer3dRef.current?.setReplay(null)
    setReplayActive(false)
    replayActiveRef.current = false
    setGoalBanner(null)
    if (goalBannerTimerRef.current) clearTimeout(goalBannerTimerRef.current)
    // the reel hands back to the horn with the picture held (the intermission
    // follows): a paused cut, never a frame of bodies snapping in "live" play
    if (session?.kind === 'reel') rendererRef.current?.pause()
    if (live) rendererRef.current?.seekFraction(live.progress)
    // Resume normal plan speed and re-sync the commentary/SFX cursors to the
    // resume point so normal play doesn't replay a burst of crossed events.
    const dur = gameDurationRef.current
    const v = viewRef.current
    if (dur > 0 && v) {
      const at = (live ?? v).progress * dur
      lastCommentaryAbsT.current = at
      cursorRef.current?.seek(at)
      lastAbsTRef.current        = at
      const planSpd = currentSpeed(planRef.current, at)
      rendererRef.current?.setSpeed(planSpd * nudgeRef.current)
    }
    if (session?.kind === 'reel' && session.period !== undefined) _showIntermission(session.period, session.resumeJumpTo ?? null)
    // (the goal that ended the game: from its replay to the final screen, there is nothing left on the ice to go back to)
    if (session?.kind === 'goal' && dur > 0 && heldAt >= dur - 1e-3 && !postgameDismissedRef.current) {
      rendererRef.current?.pause()
      _showPostgame()
    }
  }

  /** The scenes after a series (render3d/cup): 'on' while they play, 'done' when they have been shown or skipped. */
  const afterRef = useRef<'no' | 'on' | 'done'>('no')
  /** Starts them, if this game has any and they have not been on. Only the 3D picture has them: the Cup comes up in 3D after a 2D game is closed. */
  function startAfter(): boolean {
    const a = game.after, r = renderer3dRef.current
    if (!a || !r || afterRef.current !== 'no') return false
    const c = matchColours(game), won = a.winner === 'home' ? game.homeColors : game.awayColors
    let show: ReturnType<Rink3dRenderer['planAfterShow']> = null
    try { show = r.planAfterShow({
      winner: a.winner, dressed: a.dressed, captains: a.captains, seed: stableSeed(bctx.gameKey), colours: { home: [c.home as number], away: [c.away as number], [a.winner]: [won.primary, won.secondary, 0xf4f5f7] },
      ...(a.cup ? { cup: { ours: a.cup.ours, lap: a.cup.lap.map((m) => m.id), ...(a.cup.mvp ? { mvp: a.cup.mvp } : {}) } } : {}),
    }) } catch (e) { console.error('the scenes after the game could not be planned:', e) }
    if (!show) return false
    afterRef.current = 'on'
    clearBroadcast()
    setFinalCard(false)
    showDeskRef.current = { desk: new ShowDesk(afterCards(a, show.parts, { home: game.homeName, away: game.awayName })), end: () => { showDeskRef.current = null } }
    setPhase('after')
    r.setSpeed(1)
    // (the Cup's own night opens straight here: nobody dropped a puck)
    sfx.resume()
    sfx.startCrowd()
    soundscapeRef.current?.startShow(planAfterSound({ parts: show.parts, homeWon: a.winner === 'home', ...(a.cup ? { cup: a.cup.ours } : {}) }, stableSeed(bctx.gameKey)))
    try { r.startAfterShow(show) } catch (e) { r.dropShow(e) }
    if (a.cup) void client?.markCupNightSeen().catch(() => undefined)
    return true
  }
  /** They are over, or he has seen enough (click or Space). */
  function endAfter(): void {
    if (afterRef.current !== 'on') return
    afterRef.current = 'done'
    soundscapeRef.current?.endShow()
    clearBroadcast()
    renderer3dRef.current?.settleAfterShow()
    if (props.cupOnly) props.onClose()
    else _showPostgame()
  }

  function _showPostgame(): void {
    if (startAfter()) return
    setPostgame(buildPostgame(matchIndexRef.current))
    setPhase('postgame')
  }

  // ── Hero overlay: user picks a mode ──────────────────────────────────────────
  /** Picked a mode: run the broadcast open (skippable), then drop the puck. */
  function handleDropPuck(mode: PlaybackMode): void {
    // User gesture — unlock the AudioContexts
    sfx.resume()
    sfx.startCrowd()
    pendingModeRef.current = mode

    const open = openForWatchMode(planRefB.current, compactPlanRef.current, mode)
    if (open.pregameMs <= 0 || open.pregame.length === 0) {
      startPlay(mode)
      return
    }
    setPhase('pregame')
    if (open.show) startShow(open.show)
    if (renderer3dRef.current?.inPregame) {
      if (open.show?.order) soundscapeRef.current?.startShow(planShowSound(open.show.order, stableSeed(bctx.gameKey)))
      showDeskRef.current = { desk: new ShowDesk(open.pregame), end: () => startPlay(mode, true) }
      return
    }
    for (const cue of open.pregame) {
      cueTimersRef.current.push(setTimeout(() => fireCue(cue), cue.at))
    }
    pregameTimerRef.current = setTimeout(() => startPlay(mode), open.pregameMs)
  }

  const pendingModeRef = useRef<PlaybackMode>('full')
  // Picked while it loaded: straight into the opening, no second screen.
  useEffect(() => {
    if (!ready || !modeAsked || phase !== 'hero') return
    setModeAsked(null)
    handleDropPuck(modeAsked)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, modeAsked, phase])

  /** The 3D view runs its show behind the graphics (render3d/pregame); the 2D view has none and only shows its cards. */
  function startShow(show: NonNullable<BroadcastPlan['show']>): void {
    const r = renderer3dRef.current
    // (a show that cannot start is left out: the cards run, then the puck drops)
    if (r) try { r.startPregame(r.planPregame(showTerms(show))) } catch (e) { r.dropShow(e) }
  }
  function showTerms(show: NonNullable<BroadcastPlan['show']>): Parameters<Rink3dRenderer['planPregame']>[0] {
    const worth = (p: BroadcastContext['players'][string]): number => p.seasonGoals + p.seasonAssists
    const men = Object.values(bctx.players).filter((p) => p.position !== 'G').sort((a, b) => worth(b) - worth(a))
    const of = (side: 'home' | 'away'): string[] => men.filter((p) => p.side === side).map((p) => p.id)
    return { seed: stableSeed(bctx.gameKey), length: show.length, club: { home: bctx.homeColors.primary, homeAccent: bctx.homeColors.secondary }, dressed: { home: of('home'), away: of('away') }, stars: men.map((p) => p.id), ...(show.order ? { order: show.order } : {}), ...(show.cards ? { cards: show.cards } : {}), ...(show.rookie ? { rookie: show.rookie } : {}), ...(show.banner ? { banner: true as const } : {}), ...(show.number ? { number: nightMan(show.number, bctx.homeName) } : {}) }
  }

  /** Skip the open (click or Space): straight to puck drop. */
  function skipPregame(): void {
    clearBroadcast()
    // (a clean cut: the show ends where it is and every man is at the opening faceoff)
    if (renderer3dRef.current?.inPregame) rendererRef.current?.seekFraction(0)
    startPlay(pendingModeRef.current)
  }

  /** `shown`: the 3D show has just run out into the opening faceoff (not skipped). */
  function startPlay(mode: PlaybackMode, shown = false): void {
    if (pregameTimerRef.current) clearTimeout(pregameTimerRef.current)
    pregameTimerRef.current = null
    showDeskRef.current = null
    soundscapeRef.current?.endShow()
    setLiveOverlays([])
    // Build speed plan for chosen mode
    planRef.current = planFor(game.stream, mode)
    pulledRef.current = new Set()
    pullUntilRef.current = -Infinity
    setPlaybackMode(mode)
    setPhase('playing')

    // Set initial speed and play. In extended/key, cut straight to the first
    // highlight so we open on the action, not on a 30× skip.
    const dur = gameDurationRef.current
    let startAbsT = 0
    if (mode !== 'full') {
      const segs = planRef.current.filter((s) => s.speed < SKIP_SPEED)
      if (segs.length > 0 && dur > 0) {
        startAbsT = segs[0].fromAbsT
        // Cues before the first highlight were never shown — don't fire them.
        for (const c of planRefB.current.game) if (c.at < startAbsT) firedCuesRef.current.add(c.id)
        // The show ends on the men at the opening faceoff: from there the clock runs on to the first highlight as it does between
        // any two (_onUpdate finds the gap in this same tick), instead of the men at the dot being somewhere else in the next frame.
        if (shown && startAbsT > 0.5) {
          rendererRef.current?.setSpeed(nudgeRef.current)
          return
        }
        rendererRef.current?.seekFraction(startAbsT / dur)
      }
    }
    const initSpd = dur > 0 ? currentSpeed(planRef.current, startAbsT) : 1
    rendererRef.current?.setSpeed(initSpd)
    rendererRef.current?.play()
  }

  // (only the scenes after a game: they start by themselves)
  useEffect(() => {
    if (!props.cupOnly || !ready || phase !== 'hero') return
    if (!startAfter()) { props.onClose(); return }
    // the loading screen stays until the men have been drawn: no glimpse of the empty rink before them
    let left = 4, raf = requestAnimationFrame(function next() { if (left-- > 0) raf = requestAnimationFrame(next); else setOpening(null) })
    return () => cancelAnimationFrame(raf)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])
  useEffect(() => { if (props.cupOnly && err) props.onClose() }, [err, props.cupOnly]) // eslint-disable-line react-hooks/exhaustive-deps

  // Space skips the open, and what comes after a series.
  useEffect(() => {
    if (phase !== 'pregame' && phase !== 'after') return
    const onKey = (e: KeyboardEvent): void => {
      if (phase === 'after' && (e.code === 'Space' || e.code === 'Escape')) { e.preventDefault(); e.stopPropagation(); endAfter() }
      else if (e.code === 'Space') { e.preventDefault(); skipPregame() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase])

  // ── DEV viewer-truth probe API (window.__viewerProbe) ────────────────────────
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const probeViewerRef = useRef<() => ProbeViewerState>(() => ({ phase: 'hero', mode: 'full', replay: false, replayPending: false, ff: false, nudge: 1, shownScore: '' }))
  probeViewerRef.current = () => {
    const sv = (replayActiveRef.current ? heldViewRef.current : null) ?? viewRef.current
    return {
      phase: phaseRef.current,
      mode: pendingModeRef.current,
      replay: replayActiveRef.current,
      ...(replayActiveRef.current && sessionRef.current ? { replayKind: sessionRef.current.clips[sessionRef.current.i]?.kind ?? 'goal' } : {}),
      replayPending: replaySkipRef.current && !replayActiveRef.current,
      ff: ffActiveRef.current,
      nudge: nudgeRef.current,
      shownScore: sv ? `${sv.homeScore}-${sv.awayScore}` : '',
    }
  }
  const probeCtlRef = useRef({ handleDropPuck, skipPregame, handleSeek, endReplay: _endReplay, continueFromIntermission })
  probeCtlRef.current = { handleDropPuck, skipPregame, handleSeek, endReplay: _endReplay, continueFromIntermission }
  useEffect(() => {
    const probe = probeRef.current
    if (!probe) return
    const homeIds = new Set(game.homePlayerIds)
    const events = probeEventsOf(game.stream)
    const clockMap = probeClockMapOf(game.stream)
    const api = {
      reset: (): void => probe.reset(),
      drain: (): ProbeFrame[] => probe.drain(),
      /** The frames so far, not drained (contact sheet debugging). */
      peek: (): readonly ProbeFrame[] => probe.frames,
      events: (): VTEvent[] => events,
      /** The shootout's tries with their game seconds (empty: none). */
      shootouts: () => tries,
      state: () => ({
        ...probeViewerRef.current(), clock: lastAbsTRef.current, duration: gameDurationRef.current,
        home: game.homeAbbr, away: game.awayAbbr, frames: probe.frames.length, goalsSeen: probe.goals.length,
        playing: viewRef.current?.playing ?? false,
        ready: rendererRef.current !== null && gameDurationRef.current > 0,
      }),
      continueIntermission: (): void => probeCtlRef.current.continueFromIntermission(),
      /** Contact sheet (scripts/dev/contact-sheet.mjs): hold the picture on a frame, then play on. */
      pause: (): void => rendererRef.current?.pause(),
      resume: (): void => rendererRef.current?.play(),
      /** Contact sheet: hold the 3D camera on one bench (null = back to the director). */
      benchCam: (side: 'home' | 'away' | null, playerId?: string): boolean => renderer3dRef.current?.debugBench(side, playerId) ?? false,
      /** Contact sheet: a held close-up that follows its subject (a face, a sweater number, a stick at the puck, a coach, a bench). */
      /** Which athletes the 3D view drew: 'owner/...' (the owner's own rig), 'blender/...' or 'procedural'. */
      athletes: (): string => renderer3dRef.current?.debugInfo().athletes ?? 'none',
      closeUp: (kind: 'face' | 'back' | 'side' | 'coach' | 'benchWide' | null, who?: string): boolean => renderer3dRef.current?.debugCloseUp(kind, who) ?? false,
      dropPuck: (mode: PlaybackMode = 'full'): void => probeCtlRef.current.handleDropPuck(mode),
      skipPregame: (): void => probeCtlRef.current.skipPregame(),
      /** Cut to an absolute game second (as a scrub), keeping the score graphics honest. */
      jumpTo: (absT: number): void => {
        const dur = gameDurationRef.current
        if (dur <= 0) return
        if (replaySkipRef.current) probeCtlRef.current.endReplay()
        let h = 0
        let a = 0
        for (const e of events) if (e.type === 'goal' && e.absT <= absT && e.scorer) { if (homeIds.has(e.scorer)) h++; else a++ }
        prevScoreRef.current = { home: h, away: a }
        probeCtlRef.current.handleSeek(Math.max(0, Math.min(1, absT / dur)))
        rendererRef.current?.play()
      },
      report: () => runViewerTruth({ frames: probe.frames, ...meta() }),
      /** Everything the detectors need except the frames (W3 S9b: a long clip spools its
       *  frames to disk with drain() and is judged whole in node, viewer-truth.mjs). */
      meta: () => meta(),
    }
    function meta(): Omit<VTInput, 'frames'> {
      return {
        geometry: probe!.geometry ?? FALLBACK_GEOMETRY, events, cues: probe!.cues, timers: probe!.timers, clockMap,
        // a detected score change → the stream goal it belongs to
        goals: probe!.goals.map((g) => {
          const ev = [...events].reverse().find((e) => e.type === 'goal' && e.absT <= g.goalAbsT + 0.5)
          return ev ? { ...g, goalAbsT: ev.absT } : g
        }),
      }
    }
    ;(window as unknown as { __viewerProbe?: unknown }).__viewerProbe = api
    return () => {
      const w = window as unknown as { __viewerProbe?: unknown }
      if (w.__viewerProbe === api) delete w.__viewerProbe
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game])

  // DEV (probe builds only): the live story plan, for the overlay stills runner.
  useEffect(() => {
    if (!probeRef.current) return
    const api = {
      plan: (): LiveStoryPlan => livePlanRef.current,
      chances: (): BigChance[] => flowRef.current.chances,
      facts: (): unknown => bctx.liveStory ?? null,
    }
    ;(window as unknown as { __story?: unknown }).__story = api
    return () => {
      const w = window as unknown as { __story?: unknown }
      if (w.__story === api) delete w.__story
    }
  }, [bctx])

  // ── Controls ──────────────────────────────────────────────────────────────────
  function handleToggleRenderer(): void {
    const next = rendererMode === '3d' ? '2d' : '3d'
    // Keep the game where it is: the new renderer picks up the same moment.
    const v = viewRef.current
    const dur = gameDurationRef.current
    if (phase === 'playing' && v && dur > 0) {
      // mid-replay: resume at the LIVE moment the replay cut away from
      const live = replayActiveRef.current ? (heldViewRef.current ?? v) : v
      resumeRef.current = {
        absT: live.progress * dur,
        playing: replayActiveRef.current || v.playing,
        mode: pendingModeRef.current,
      }
    } else if (phase === 'pregame') {
      resumeRef.current = { absT: 0, playing: true, mode: pendingModeRef.current }
    }
    if (replayActiveRef.current || replaySkipRef.current) {
      sessionRef.current = null
      setReplayCaption(null)
      replaySkipRef.current = false
      heldViewRef.current = null
      replayActiveRef.current = false
      setReplayActive(false)
      setGoalBanner(null)
    }
    ffActiveRef.current = false
    setFfClock(null)
    writeRendererPref(next)
    setRendererMode(next)
    setView(null)
    setErr(null)
    setPhase(resumeRef.current ? 'playing' : 'hero')
    clearBroadcast()
  }

  function handleCamPreset(preset: CameraPreset): void {
    setCamPreset(preset)
    writeMatchCamera(preset)
    renderer3dRef.current?.setCamera(preset)
  }

  const menName = (id: string): string =>
    id === REF_HELMET ? 'Referee' : id === LINESMAN_HELMET ? 'Linesman' : `${game.playerNumbers?.[id] ?? ''} ${surnameOf(game.playerNames[id] ?? '')}`.trim()
  /** Click a man on the ice: his helmet camera is one more click away. Anywhere else puts it away. */
  function handlePick(e: React.MouseEvent): void {
    const r = renderer3dRef.current
    const b = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - b.left
    const y = e.clientY - b.top
    const id = r && phase === 'playing' && !replayActive ? r.pickPlayer(x, y) : null
    setPicked(id ? { id, x: Math.max(100, Math.min(b.width - 100, x)), y } : null)
  }
  useEffect(() => {
    if (!picked || pickHeld) return
    const t = setTimeout(() => setPicked(null), 8000)
    return () => clearTimeout(t)
  }, [picked, pickHeld])
  useEffect(() => { if (camPreset !== 'helmet') setCamBefore(camPreset) }, [camPreset])

  function handleDirectorPace(p: DirectorPace): void {
    setDirectorPace(p)
    writeDirectorPace(p)
    renderer3dRef.current?.setDirectorPace(p)
  }

  function handleHelmetPlayer(id: string): void {
    setHelmetPlayer(id)
    const r = renderer3dRef.current
    if (r instanceof Rink3dRenderer) r.setHelmetPlayer(id || null)
  }

  function handlePresentation(p: PresentationSetting): void {
    writePresentation(p)
    setPresentation(p)
  }

  function handleSfxToggle(): void {
    const next = !sfxEnabled
    setSfxEnabled(next)
    sfx.setEnabled(next)
  }

  function handleStoryToggle(): void {
    const next = !storyOn
    setStoryOn(next)
    writeFlag(LS_STORY, next)
    if (!next) clearStory()
  }

  function handlePacing(v: FramePacing): void {
    setPacing(v)
    writeFramePacing(v)
    renderer3dRef.current?.setSteadyPace(v === 'steady')
  }

  function handleReplayAnglesToggle(): void {
    const next = !replayAngles
    setReplayAngles(next)
    writeFlag(LS_REPLAY_ANGLES, next)
    // off mid-package: this angle is the last one
    const s = sessionRef.current
    if (!next && s?.kind === 'goal') s.clips = s.clips.slice(0, s.i + 1)
  }

  function handlePeriodReelToggle(): void {
    const next = !periodReelOn
    setPeriodReelOn(next)
    writeFlag(LS_PERIOD_REEL, next)
    if (!next && sessionRef.current?.kind === 'reel') _endReplay()
  }

  function handleChanceToggle(): void {
    const next = !chancePulls
    setChancePulls(next)
    writeFlag(LS_CHANCES, next)
  }

  function handleNudge(mult: number): void {
    setNudge(mult)
    nudgeRef.current = mult
    // Apply immediately
    const dur = gameDurationRef.current
    const v = viewRef.current
    if (dur > 0 && v) {
      const at = v.progress * dur
      const planSpd = currentSpeed(planRef.current, at)
      rendererRef.current?.setSpeed(planSpd * mult)
    }
  }

  function handlePause(): void {
    rendererRef.current?.toggle()
  }

  function handleSeek(fraction: number): void {
    seeksRef.current++
    seekingRef.current = true
    try {
      rendererRef.current?.seekFraction(fraction)
    } finally {
      seekingRef.current = false
    }
    clearBroadcast()
    pullUntilRef.current = -Infinity
    const dur = gameDurationRef.current
    if (dur > 0) {
      const at = fraction * dur
      // Seeking back re-arms the cues after the seek point.
      const fired = firedCuesRef.current
      for (const c of planRefB.current.game) if (c.at > at) fired.delete(c.id)
      for (const w of [...stopDoneRef.current]) if (w > at) stopDoneRef.current.delete(w)
      // A scrub past a break skips it; a scrub back before one re-arms it.
      for (const b of matchIndexRef.current.intermissions) {
        if (b.absT <= at) shownBreaksRef.current.add(b.period)
        else shownBreaksRef.current.delete(b.period)
      }
      const backfill = commentaryLinesRef.current.filter((l) => l.absT <= at)
      setVisibleLines(backfill.slice(-FEED_KEEP))
      lastCommentaryAbsT.current = at
      lastAbsTRef.current        = at
      storyAbsRef.current        = at
      cursorRef.current?.seek(at)
      // back before a goal, it can be scored (and celebrated) again; ahead of one, it is on the board
      if (timelineRef.current) prevScoreRef.current = timelineRef.current.scoreAt(at)
      lastGoalEventRef.current = null
      postgameDismissedRef.current = postgameDismissedRef.current && at >= dur - 0.5
      // Also apply correct plan speed at seek destination
      const planSpd = currentSpeed(planRef.current, at)
      rendererRef.current?.setSpeed(planSpd * nudgeRef.current)
    }
  }

  /** The live place in the game: a replay holds it. */
  function nowAt(): number {
    const v = replayActiveRef.current ? heldViewRef.current : viewRef.current
    return (v?.progress ?? 0) * gameDurationRef.current
  }
  const barLocked = (): boolean => replayActiveRef.current || ffActiveRef.current
  function seekTo(t: number): void {
    const dur = gameDurationRef.current
    if (dur <= 0 || barLocked()) return
    // a goal replay waiting its turn belongs to the moment being left
    pendingReplayRef.current = null
    replaySkipRef.current = false
    bannerUntilRef.current = Infinity
    setGoalBanner(null)
    handleSeek(Math.max(0, Math.min(1, t / dur)))
  }
  /** Back, or ahead. Ahead of the furthest point is a decision to skip: what it passes is shown. */
  const handleSkip = (s: number): void => {
    const at = nowAt()
    // (the end of a period stops a skip: the intermission is not jumped by accident)
    const brk = s > 0 ? matchIndexRef.current.intermissions.find((b) => b.absT > at + 0.5 && b.absT <= at + s && !shownBreaksRef.current.has(b.period)) : undefined
    seekTo(brk ? brk.absT - 0.2 : at + s)
  }
  function handleFrame(dir: 1 | -1): void {
    if (barLocked() || viewRef.current?.playing) return
    const r = rendererRef.current
    if (dir > 0 && r instanceof Rink3dRenderer) r.stepFrame(1 / 30)
    else seekTo(nowAt() + dir / 30)
  }
  function handleLive(): void {
    seekTo(furthestRef.current.t)
    rendererRef.current?.play()
  }
  function toggleFull(): void {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    else if (full) setFull(false)
    else {
      setFull(true)
      // (off-screen and test windows refuse it: the layout still fills the window)
      void document.documentElement.requestFullscreen().catch(() => undefined)
    }
  }
  useEffect(() => {
    const onChange = (): void => { if (!document.fullscreenElement) setFull(false) }
    document.addEventListener('fullscreenchange', onChange)
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    }
  }, [])
  useEffect(() => {
    const id = requestAnimationFrame(() => rendererRef.current?.resize())
    return () => cancelAnimationFrame(id)
  }, [full])

  /** Clip: what the last thing that happened was, else the last ten seconds. */
  function openClip(open: boolean): void {
    openPanel('clip')(open)
    if (!open) { setClip(null); return }
    rendererRef.current?.pause()
    const at = nowAt()
    const far = furthestRef.current.t
    const last = revealed(marks, at).filter((m) => m.kind !== 'period' && at - m.t < 45).pop()
    setClip(clipDraftOf(last ?? null, at, far, camPreset, helmetPlayer, game))
  }
  async function keepClip(d: ClipDraft): Promise<void> {
    try {
      await saveReplay(buildReplay(game, gameDurationRef.current, { name: d.name, from: d.from, to: Math.min(d.to, furthestRef.current.t), at: d.at, camera: d.camera, kits: kitsRef.current }))
      toast('Saved to My Replays', 'success')
      openClip(false)
    } catch (e) {
      toast(e instanceof Error ? e.message : 'The replay could not be saved', 'error')
    }
  }

  // The match's keys. (A replay on screen has its own: Space, Enter or Esc ends it.)
  const keysRef = useRef<(e: KeyboardEvent) => void>(() => undefined)
  keysRef.current = (e) => {
    if (phase !== 'playing' || e.ctrlKey || e.metaKey || e.altKey) return
    const el = e.target as HTMLElement | null
    if (el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable)) {
      // a slider keeps its arrows; typing keeps everything
      if (!(el instanceof HTMLInputElement && el.type === 'range' && !e.key.startsWith('Arrow'))) return
    }
    if (replayActiveRef.current && e.key.toLowerCase() !== 'm' && e.key.toLowerCase() !== 'f') return
    const act: Record<string, () => void> = {
      ' ': handlePause, k: handlePause, j: () => handleSkip(-10), l: () => handleSkip(10),
      arrowleft: () => handleSkip(e.shiftKey ? -30 : -5), arrowright: () => handleSkip(e.shiftKey ? 30 : 5),
      ',': () => handleFrame(-1), '.': () => handleFrame(1), f: toggleFull, m: handleSfxToggle, c: () => openClip(!clip),
    }
    const go = act[e.key.toLowerCase()]
    if (!go) return
    e.preventDefault()
    go()
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => keysRef.current(e)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  function handleReplayPref(p: ReplayPref): void {
    writeReplayPref(p)
    setReplayPref(p)
    // turned off mid-replay: back to the live game now
    if (!replaysOn(p, pendingModeRef.current) && replaySkipRef.current) _endReplay()
  }

  // A replay can be cut short from the keyboard (Space / Enter / Esc) — no
  // on-screen "skip" button, and it always ends by itself.
  useEffect(() => {
    if (!replayActive) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.code === 'Space' || e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); _endReplay() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replayActive])

  // Scorebug power-play strip, from the stream's own penalties.
  const absNow = view ? view.progress * gameDurationRef.current : 0
  // (nothing left to play at the end of the game)
  const ppNow = absNow >= gameDurationRef.current - 1e-3 ? null : ppWindows.find((w) => w.fromAbsT <= absNow && absNow < w.toAbsT) ?? null
  const ppLabel = (w: NonNullable<typeof ppNow>, at: number): string => {
    const left = ppSecondsLeft(w, ppClockMap, at)
    return left === null ? ppRemaining(w.toAbsT, at) : ppRemaining(left, 0)
  }
  const showBroadcast = presentation !== 'off'
  showBroadcastRef.current = showBroadcast

  const userSide = game.userIsHome ? 'home' : 'away'

  // What the score graphics show: the live view, except during a replay, when
  // they hold the score/clock from the moment we cut to it.
  const held = replayActive ? heldViewRef.current : null
  const shownView: MatchView | null = view && held
    ? { ...view, homeScore: held.homeScore, awayScore: held.awayScore, clock: held.clock, period: held.period }
    : view

  // Live stats (SOG on the bug, the side panel): folded to the LIVE clock
  // (held through a replay), bucketed to 2 game-seconds so the fold runs a few
  // times a second of play rather than every frame.
  const liveAbsT = ffAbs ?? ((held ?? view) ? (held ?? view)!.progress * gameDurationRef.current : 0)
  const shootout = takeAt(tries, liveAbsT)
  const liveBucket = phase === 'hero' || phase === 'pregame' ? -1 : Math.floor(liveAbsT / 2) * 2
  const liveStats: MatchStats | null = useMemo(
    () => (liveBucket < 0 ? null : computeMatchStats(matchIndex, liveBucket)),
    [matchIndex, liveBucket],
  )
  // Flow strip: momentum + the shots so far, on the same 2-second bucket.
  const flowShots = useMemo(() => (liveBucket < 0 ? [] : shotsUpTo(flow, liveBucket)), [flow, liveBucket])
  const flowMomentum = liveBucket < 0 ? 0 : momentumAt(flow, liveAbsT)
  // the box is up only while it has something to say (the corner is clean ice the rest of the time)
  const flowUp = useMemo(() => liveBucket >= 0 && momentumNews(flow, liveBucket), [flow, liveBucket])
  const flowFlash = useMemo(
    () => (liveBucket < 0 ? null : chancesBetween(flow, liveBucket - 4, liveBucket)[0] ?? null),
    [flow, liveBucket],
  )
  // (not between highlights: the line would tell the score of play he has not seen)
  const scorePlans = useMemo(() => planLines(game.stream), [game])
  const milestoneUp = liveOverlays.some((c) => c.data.kind === 'milestone')
  const flowFree = storyOn && phase === 'playing' && !ffClock && !replayActive && !milestoneUp && hostSize.w >= 640
  const planSeen = useRef({ turn: { next: 0, seen: 0 }, seeks: -1, game: null as unknown, ms: 0 })
  const [planTurn, setPlanTurn] = useState(planSeen.current.turn)
  useEffect(() => {
    const p = planSeen.current, now = performance.now(), dt = Math.min(0.5, (now - p.ms) / 1000) // (while it is paused nothing comes here)
    if (p.seeks !== seeksRef.current || p.game !== game) Object.assign(p, { turn: planTurnAt(scorePlans, liveAbsT), seeks: seeksRef.current, game })
    else p.turn = planTurnStep(scorePlans, p.turn, liveAbsT, dt, flowFree && !flowFlash)
    p.ms = now
    setPlanTurn((t) => (t.next === p.turn.next ? t : p.turn))
  }, [game, scorePlans, liveAbsT, flowFree, flowFlash])
  const flowPlan = liveBucket < 0 || playbackMode !== 'full' ? null : planLineUp(scorePlans, planTurn, liveAbsT)

  // The final horn → the postgame screen (F-5), once any goal replay is done.
  const ended = !!view?.ended
  useEffect(() => {
    if (phase === 'after' && ended) {
      const t = setTimeout(endAfter, 1200)
      return () => clearTimeout(t)
    }
    if (phase !== 'playing' || !ended || replayActive || postgameDismissedRef.current) return
    const t = setTimeout(() => {
      if (replaySkipRef.current || postgameDismissedRef.current) return
      _showPostgame()
    }, game.after && afterRef.current === 'no' ? 250 : 1400)
    return () => clearTimeout(t)
  }, [phase, ended, replayActive])

  function stayOnIce(): void {
    postgameDismissedRef.current = true
    setPostgame(null)
    setPhase('playing')
  }

  function handlePanel(next: SideTab | 'closed'): void {
    writePanelPref(next)
    setPanel(next)
    requestAnimationFrame(() => rendererRef.current?.resize())
  }

  const feed = <LiveFeed lines={visibleLines} empty={phase === 'hero' ? 'Pick a mode to begin…' : 'Awaiting first event…'} />

  // The bar, redrawn ten times a second and when something on it changes, not with every frame of the picture (the
  // handlers it is given read the game off refs; the settings they close over are in the list).
  const barAt = Math.floor((Math.min(gameDurationRef.current || Infinity, held ? held.progress * gameDurationRef.current : ffAbs ?? absNow)) * 10) / 10
  const bar = useMemo(() => (phase !== 'playing' ? null : (
    <PlaybackBar
      axis={axis} marks={marks} names={game.playerNames} abbrs={abbrs} inks={inks}
      at={barAt} furthest={furthestRef.current.t}
      playing={!!view?.playing} ended={ended} locked={replayActive || ffClock !== null}
      onToggle={handlePause} onSeek={seekTo} onSkip={handleSkip} onFrame={handleFrame} onLive={handleLive}
      range={clip ? { from: clip.from, to: clip.to } : null} zoom={clip?.zoom ?? null}
      onRange={(r) => setClip((c) => (c ? { ...c, ...r } : c))}
      volume={<VolumeControl on={sfxEnabled} onMute={handleSfxToggle} open={barPanel === 'sound'} onOpen={openPanel('sound')} />}
      speed={
        <BarMenu icon={Icons.FastForward} title="Speed" label={`${nudge}×`} open={barPanel === 'speed'} onOpen={openPanel('speed')}>
          <BarChoice label="Speed" value={nudge} options={NUDGE_MULTIPLIERS.map((m) => ({ id: m as number, label: `${m}×` }))} onPick={handleNudge} />
        </BarMenu>
      }
      right={<>
        {rendererMode === '3d' && (
          <BarMenu icon={Icons.Broadcast} title="Camera" label={CAMERA_LABELS[camPreset]} open={barPanel === 'camera'} onOpen={openPanel('camera')}>
            <h4>Camera</h4>
            <BarChoice label="View" value={camPreset} options={CAMERA_PRESETS.map((c) => ({ id: c, label: CAMERA_LABELS[c], ...(CAMERA_HINTS[c] ? { hint: CAMERA_HINTS[c] } : {}) }))} onPick={handleCamPreset} />
            {camPreset === 'director' && <BarChoice label="Cuts" value={directorPace} options={DIRECTOR_PACES} onPick={handleDirectorPace} />}
            {camPreset === 'helmet' && (
              <label className="pb-field"><span>Whose helmet</span>
                <select value={helmetPlayer} onChange={(e) => handleHelmetPlayer(e.target.value)}>
                  <option value="">Nearest the play</option>
                  <HelmetOptions men={helmetOptions} />
                </select>
              </label>
            )}
          </BarMenu>
        )}
        <BarMenu icon={Icons.Cut} title="Clip (C)" label="Clip" sticky open={barPanel === 'clip'} onOpen={openClip}>
          {clip && <ClipPanel draft={clip} onChange={setClip} men={helmetOptions} span={(t) => axis.clockAt(t)} onSave={(d) => void keepClip(d)} canSave={replayBridge() !== null} />}
        </BarMenu>
        <BarMenu icon={Icons.Star} title="Highlights so far" label="Highlights" open={barPanel === 'events'} onOpen={openPanel('events')} wide>
          <EventList marks={revealed(marks, furthestRef.current.t)} names={game.playerNames} abbrs={abbrs} inks={inks}
            onPick={(t) => { setBarPanel(null); seekTo(t); rendererRef.current?.play() }}
            onReplays={() => { setBarPanel(null); rendererRef.current?.pause(); useMyReplays.getState().show() }} />
        </BarMenu>
        <BarMenu icon={Icons.Settings} title="Match settings" open={barPanel === 'settings'} onOpen={openPanel('settings')}>
          <h4>Match settings</h4>
          <BarChoice label="Picture" value={rendererMode} options={[{ id: '3d', label: '3D' }, { id: '2d', label: '2D' }]} onPick={(m) => { if (m !== rendererMode) handleToggleRenderer() }} />
          {rendererMode === '3d' && <>
            <BarChoice label="Frame pacing" value={pacing} options={[{ id: 'steady', label: 'Steady' }, { id: 'fastest', label: 'Fastest' }]} onPick={handlePacing} />
            <p className="pb-note">For screens of 120 Hz and up. Steady: even motion. Fastest: more frames, less even.</p>
          </>}
          <BarChoice label="TV graphics" value={presentation} options={[{ id: 'full', label: 'Full' }, { id: 'compact', label: 'Compact' }, { id: 'off', label: 'Off' }]} onPick={handlePresentation} />
          <BarChoice label="Story graphics, bench cam and momentum" value={storyOn ? 'on' : 'off'} options={ON_OFF} onPick={(v) => { if ((v === 'on') !== storyOn) handleStoryToggle() }} />
          {classic && <BarChoice label={t('classic.strength')} value={String(oldK)} options={STRENGTHS.map((k, i) => ({ id: String(k), label: t((['classic.light', 'classic.normal', 'classic.full'] as const)[i]!) }))} onPick={(v) => { const k = Number(v); setOldK(k); writeClassic({ strength: k }); const r = rendererRef.current; if (r instanceof Rink3dRenderer) r.classicStrength = k }} />}
          <BarChoice label="Goal replays" value={replayPref} options={[{ id: 'auto', label: 'Auto', hint: 'In every mode but Key Moments' }, { id: 'on', label: 'On' }, { id: 'off', label: 'Off' }]} onPick={handleReplayPref} />
          <BarChoice label="Extra goal angles" value={replayAngles ? 'on' : 'off'} options={ON_OFF} onPick={(v) => { if ((v === 'on') !== replayAngles) handleReplayAnglesToggle() }} />
          <BarChoice label="Period highlights at the intermission" value={periodReelOn ? 'on' : 'off'} options={ON_OFF} onPick={(v) => { if ((v === 'on') !== periodReelOn) handlePeriodReelToggle() }} />
          {playbackMode !== 'full' && <BarChoice label="Pull big chances into the highlights" value={chancePulls ? 'on' : 'off'} options={ON_OFF} onPick={(v) => { if ((v === 'on') !== chancePulls) handleChanceToggle() }} />}
        </BarMenu>
        <BarButton icon={full ? Icons.Minimize : Icons.Maximize} title={full ? 'Leave full screen (F)' : 'Full screen (F)'} active={full} onClick={toggleFull} />
      </>}
    />
  )),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [phase, game, bctx, barAt, Math.floor(furthestRef.current.t * 10), view?.playing, ended, replayActive, ffClock !== null, clip, barPanel, sfxEnabled, nudge, rendererMode,
    camPreset, directorPace, helmetPlayer, presentation, storyOn, replayPref, replayAngles, periodReelOn, playbackMode, chancePulls, full, pacing, oldK])

  // ── Render ────────────────────────────────────────────────────────────────────
  const openFrom = props.openingFrom ?? 0
  // (the 2D rink is drawn wide: a narrow set would only make it small)
  const narrow = !!classic?.narrow && rendererMode === '3d'
  return (
    <section style={{ position: 'relative', minHeight: phase === 'intermission' || phase === 'postgame' ? 'calc(100vh - 32px)' : undefined }}>
      {opening && !err && <MatchLoading facts={openingFromContext(props.openingContext ?? bctx)} step={opening.step} share={openFrom + (1 - openFrom) * opening.share} onLeave={props.onClose}
        {...(phase === 'hero' && !props.cupOnly ? { mode: modeAsked, onMode: setModeAsked } : {})} />}
      {/* ── Top bar ──────────────────────────────────────────────────────
          One scoreboard only: the broadcast bug on the ice (F-23). */}
      <div className="match-head" hidden={props.cupOnly} style={props.cupOnly ? { display: 'none' } : undefined}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
          <span className="match-head-teams">
            {game.awayAbbr} <span style={{ color: MUTED, fontWeight: 600 }}>@</span> {game.homeAbbr}
          </span>
          <span style={{ color: MUTED, fontSize: 12 }}>{game.awayName} at {game.homeName}</span>
          {game.outdoor && <span className="chip chip-info" data-testid="outdoor-line" style={{ fontSize: 11 }}>{outdoorLine(game.outdoor)}</span>}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {/* Match panel: live stats / ratings / feed beside the ice (F-6) */}
          <button className="btn btn-ghost" onClick={() => handlePanel(panel === 'closed' ? 'stats' : 'closed')}
            title={panel === 'closed' ? 'Show the match panel (stats, ratings, feed)' : 'Hide the match panel'}
            style={panel !== 'closed' ? modeActiveStyle : undefined}>
            <Icon size={14}><Icons.Chart /></Icon> Match panel
          </button>

          <button onClick={props.onClose} className="btn">
            {view?.ended ? 'Back to hub' : 'Leave game'}
          </button>
        </div>
      </div>

      {/* ── The stage: viewport + match panel, the playback bar under them ── */}
      {/* (the intermission and the final screen come up over the page: a full view would hide them) */}
      <div className={`match-stage${props.cupOnly || (full && phase !== 'intermission' && phase !== 'postgame') ? ' full' : ''}`}>
      <div className="match-row" style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>

        {/* ── Viewport ──────────────────────────────────────────────────── */}
        <div className={classic ? `classic classic-${classic.era}${rendererMode === '3d' ? '' : ' flat'}` : undefined} style={{ position: 'relative', flex: 1, minWidth: 0, containerType: 'inline-size',
          ...(classic ? { '--ck': oldK } as React.CSSProperties : {}), ...(narrow ? { maxWidth: full ? 'calc((100vh - 64px) * 4 / 3)' : 'calc((100vh - 215px) * 4 / 3)', margin: '0 auto' } : {}) }}>
          <div ref={hostRef} className="match-canvas" onClick={handlePick} style={{
            width: '100%', aspectRatio: narrow ? '4 / 3' : '2.35 / 1',
            // (the 3D picture takes the height the window has, up to 16:9; the 2D rink is drawn 2.35 wide)
            ...(rendererMode === '3d' && !narrow ? { minHeight: 'min(calc(100vh - 215px), 56.25cqw)' } : {}),
            background: '#0c1016', borderRadius: 10, overflow: 'hidden',
          }} />

          {/* (drawn once unseen while the match opens: the first goal does not wait for their programs) */}
          {!opening && <WarmCards ctx={bctx} bounds={hostSize} />}
          {/* Broadcast package: scorebug + TV graphics over either renderer */}
          {phase !== 'hero' && (
            <div className="bc-layer">
              {phase === 'playing' && !ffClock && shootout && !replayActive && !ended && liveAbsT < gameDurationRef.current && (
                <ShootoutBug takes={tries} take={shootout} now={liveAbsT} home={bctx.homeAbbr} away={bctx.awayAbbr}
                  name={game.playerNames[shootout.end.shooter] ?? ''} number={game.playerNumbers?.[shootout.end.shooter]}
                  goals={bctx.players[shootout.end.shooter]?.seasonGoals}
                  skip={() => { shownDecision.current = tries.at(-1); handleSeek(1) }} />
              )}
              {phase === 'playing' && !ffClock && (!shootout || replayActive || ended || liveAbsT >= gameDurationRef.current) && (
                <Scorebug ctx={bctx} view={shownView} pp={replayActive ? null : ppNow}
                  ppRemaining={ppNow ? ppLabel(ppNow, absNow) : null} replay={replayActive}
                  sog={liveStats ? { home: liveStats.home.shots, away: liveStats.away.shots } : null} />
              )}
              {showBroadcast && phase === 'pregame' && <div className="bc-live"><i /> LIVE</div>}
              {showBroadcast && (
                <BroadcastOverlayLayer ctx={bctx} live={liveOverlays.filter((c) => {
                    if (c.data.kind === 'faceoffLines') return !(storyLT || (benchBeat && captionFits(benchOwner(benchBeat), shotOn)))
                    if (c.data.kind === 'penaltyCall') return captionUp === c.id
                    // (the final score waits until the winners stand together; an intermission has said the period's)
                    if (c.data.kind === 'periodSummary') return c.data.summary.final ? (finalCard ?? ended) && phase === 'playing' : !shootout && !shownBreaksRef.current.has(c.data.summary.period) // (the first shooter does not wait behind the overtime's table)
                    const owner = overlayOwner(c.data)
                    return !owner || captionFits(owner, shotOn)
                  })}
                  projector={projectorOf(rendererRef.current)} bounds={hostSize} />
              )}
              {/* Live story layer: the career on screen, the bench, the flow */}
              {!shootout && flowFree && (flowUp || flowPlan) && (
                <FlowStrip ctx={bctx} momentum={flowMomentum} shots={flowShots} absT={liveAbsT}
                  flash={playbackMode === 'full' ? flowFlash : null} plan={flowPlan} />
              )}
              {storyOn && showBroadcast && phase === 'playing' && storyLT && !ffClock && (
                <div className="st-in" key={storyLT.id}><StoryLowerThird ctx={bctx} beat={storyLT} /></div>
              )}
              {storyOn && phase === 'playing' && benchBeat && !ffClock && captionFits(benchOwner(benchBeat), shotOn) && (
                <div className="st-in" key={benchBeat.id}><BenchCam ctx={bctx} beat={benchBeat} /></div>
              )}
            </div>
          )}
          {wipe && phase === 'playing' && (
            <ReplayWipe key={wipe.key} ctx={bctx} side={wipe.side}
              onStart={() => { if (wipeRef.current) wipeRef.current.at = performance.now() }} onDone={() => setWipe((w) => (w === wipe ? null : w))} />
          )}
          {phase === 'pregame' && (
            <button className="bc-skip" onClick={skipPregame} title="Skip the open (Space)">
              SKIP OPEN ›
            </button>
          )}

          {/* Hero overlay — pick a mode before play starts */}
          {phase === 'after' && (
            <button className="bc-skip" onClick={endAfter} title="Skip this (Space)">
              SKIP ›
            </button>
          )}
          {phase === 'hero' && !opening && !modeAsked && !props.cupOnly && (
            <div style={heroOverlayStyle}>
              <div style={{ textAlign: 'center', marginBottom: 24 }}>
                <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 8 }}>
                  <Icon color="var(--violet-h)" style={{ fontSize: 36 }}><Icons.Replay /></Icon>
                </div>
                <div style={{ fontFamily: 'var(--display)', fontSize: 31, lineHeight: 1, fontWeight: 800, color: 'var(--text)', letterSpacing: 0 }}>
                  DROP THE PUCK
                </div>
                <div style={{ color: MUTED, fontSize: 13, marginTop: 6 }}>
                  {game.awayAbbr} @ {game.homeAbbr}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
                {WATCH_MODES.map((m) => <ModeCard key={m.mode} title={m.title} subtitle={m.time} desc={m.desc} onClick={() => handleDropPuck(m.mode)} />)}
              </div>
            </div>
          )}

          {/* GOAL banner (without the broadcast package; with it, the on-ice tag
              and lower third are the goal graphics). No replay buttons: replays
              are a setting and run by themselves. */}
          {goalBanner && !showBroadcast && (
            <div style={goalBannerStyle}>
              <div style={{ fontSize: 26, fontWeight: 800 }}>{goalBanner.text}</div>
            </div>
          )}

          {/* REPLAY watermark (the scorebug carries the tag when the broadcast package is on) */}
          {replayActive && !(showBroadcast && phase === 'playing') && (
            <div style={{ ...replayBadgeStyle, ...(showBroadcast ? { top: 48 } : {}) }}>REPLAY</div>
          )}

          {/* Replay package: the angle / the moment, and the reel's place in the period */}
          {replayActive && replayCaption && (
            <div className="bc-layer">
              <ReplayPlate ctx={bctx} side={replayCaption.clip.who[0] && !game.homePlayerIds.includes(replayCaption.clip.who[0]) ? 'away' : 'home'}
                kicker={replayCaption.session === 'reel' && replayCaption.period !== undefined
                  ? `${PERIOD_WORDS[replayCaption.period] ?? 'OT'} PERIOD HIGHLIGHTS · ${replayCaption.i + 1}/${replayCaption.n}`
                  : replayCaption.session === 'goal' && replayCaption.n > 1 ? `${replayCaption.clip.angleLabel} · ${replayCaption.i + 1}/${replayCaption.n}` : null}
                text={clipCaption(replayCaption.clip, game.playerNames)} />
            </div>
          )}
          {replayActive && replayCaption?.session === 'reel' && (
            <button className="bc-skip" onClick={() => _endReplay()} title="Skip the period highlights (Space)">
              SKIP HIGHLIGHTS ›
            </button>
          )}

          {/* Whose eyes these are, while the Director is in a helmet */}
          {eyesOf && !replayActive && phase === 'playing' && (
            <div style={eyesTagStyle}>
              <span style={{ fontSize: 9, letterSpacing: 2, color: '#ffd700', fontWeight: 800 }}>HELMET CAM</span>
              <span style={{ fontSize: 13, fontWeight: 700 }}>{menName(eyesOf)}</span>
            </div>
          )}

          {picked && phase === 'playing' && !replayActive && (
            <button className="btn btn-primary btn-sm pb-pick" style={{ left: picked.x, top: Math.max(44, picked.y) }}
              title="See the game through his eyes" onMouseEnter={() => setPickHeld(true)} onMouseLeave={() => setPickHeld(false)}
              onClick={() => { handleHelmetPlayer(picked.id); handleCamPreset('helmet'); setPicked(null); setPickHeld(false) }}>
              <Icon size={16}><Icons.Watch /></Icon> Switch to helmet cam: {menName(picked.id)} ›
            </button>
          )}
          {rendererMode === '3d' && camPreset === 'helmet' && phase === 'playing' && !replayActive && (
            <button className="btn btn-sm pb-back" onClick={() => handleCamPreset(camBefore)}>‹ Back to {CAMERA_LABELS[camBefore]}</button>
          )}

          {/* Stoppage chip */}
          {stoppageChip && (
            <div style={stoppageChipStyle}>{stoppageChip}</div>
          )}

          {/* Fast-forward interstitial: the spinning clock between highlights */}
          {ffClock && (
            <DeadAir clock={ffClock} mode={playbackMode} stats={ffInfo?.stats ?? null} abbrs={abbrs} line={ffInfo?.line ?? null} />
          )}
        </div>

        {/* ── Match panel: stats / ratings / feed, beside the ice so it never
            covers the play (F-6). Works the same over 2D and 3D. ────────── */}
        {!props.cupOnly && panel !== 'closed' && liveStats && (
          <LiveMatchPanel stats={liveStats} index={matchIndex} inks={inks}
            tab={panel} onTab={handlePanel} height={hostSize.h} feed={feed} />
        )}
        {!props.cupOnly && panel !== 'closed' && !liveStats && (
          <div style={tickerContainerStyle}>
            <div style={tickerHeaderStyle}>
              <span style={{ color: MUTED, fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1 }}>
                Play-by-play
              </span>
            </div>
            {feed}
          </div>
        )}
      </div>

      {bar}
      </div>

      {err && (
        <pre style={{
          marginTop: 12, padding: 12, background: '#2a1416',
          color: '#ff9a9a', borderRadius: 8, fontSize: 12, whiteSpace: 'pre-wrap',
        }}>
          Renderer error: {err}
        </pre>
      )}

      {/* ── Intermission (F-3) and postgame (F-5): screens in the flow ──── */}
      {phase === 'intermission' && intermission && (
        <IntermissionScreen report={intermission} abbrs={abbrs} inks={inks} userSide={userSide}
          onContinue={continueFromIntermission}
          {...(storyOn && livePlan.room[intermission.period] ? { room: livePlan.room[intermission.period] } : {})}
          {...(props.intermissionDecisions ? { decisions: props.intermissionDecisions } : {})} />
      )}
      {phase === 'postgame' && postgame && (
        <PostgameScreen report={postgame} abbrs={abbrs} inks={inks} names={game.playerNames}
          playoff={bctx.playoff} onBack={props.onClose} onStay={stayOnIce} />
      )}
    </section>
  )
}

// ── Sub-components ────────────────────────────────────────────────────────────

function ModeCard(props: {
  title: string
  subtitle: string
  desc: string
  onClick: () => void
}): JSX.Element {
  const [hover, setHover] = useState(false)
  return (
    <button
      className="btn"
      onClick={props.onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        width: 160, padding: '16px 12px', textAlign: 'center', whiteSpace: 'normal',
        background: hover ? 'var(--bg3)' : 'var(--bg2)',
        border: `1px solid ${hover ? 'var(--accent)' : 'rgba(var(--rs-ice-rgb), 0.22)'}`,
        borderRadius: 10, cursor: 'pointer', transition: 'all 0.15s ease',
        display: 'flex', flexDirection: 'column', gap: 4,
      }}
    >
      <span style={{ fontWeight: 700, fontSize: 19, color: 'var(--text)' }}>{props.title}</span>
      <span style={{ fontWeight: 600, fontSize: 13, color: 'var(--violet-h)' }}>{props.subtitle}</span>
      <span style={{ fontFamily: 'var(--rs-font-body)', fontWeight: 400, fontSize: 11, letterSpacing: 0, color: 'var(--muted)', marginTop: 4 }}>{props.desc}</span>
    </button>
  )
}

// ── Styles ────────────────────────────────────────────────────────────────────

const modeActiveStyle: CSSProperties = {
  background: 'var(--violet)',
  color: 'var(--accent-ink)',
  borderColor: 'var(--violet)',
}

const heroOverlayStyle: CSSProperties = {
  position: 'absolute', inset: 0,
  background: 'rgba(10,6,22,0.88)',
  backdropFilter: 'blur(4px)',
  display: 'flex', flexDirection: 'column',
  alignItems: 'center', justifyContent: 'center',
  borderRadius: 10, zIndex: 20,
  padding: 24,
}

const goalBannerStyle: CSSProperties = {
  position: 'absolute', bottom: 20, left: '50%',
  transform: 'translateX(-50%)',
  background: 'linear-gradient(135deg, rgba(211,59,59,0.95), rgba(180,30,30,0.98))',
  color: '#fff', textAlign: 'center',
  padding: '14px 28px', borderRadius: 12,
  pointerEvents: 'none', zIndex: 15,
  boxShadow: '0 4px 32px rgba(0,0,0,0.7)',
  textShadow: '0 2px 6px rgba(0,0,0,0.5)',
  animation: 'fadeIn 0.18s ease',
  minWidth: 240,
}

/* ── DEV viewer-truth probe store (see render3d/viewerProbe.ts) ─────────────── */
interface ProbeStore {
  frames: ProbeFrame[]
  timers: VTTimer[]
  goals: VTGoal[]
  cues: VTCue[]
  geometry: ProbeGeometry | null
  push(f: ProbeFrame, viewer: ProbeViewerState): void
  drain(): ProbeFrame[]
  reset(): void
}
/** ~4 minutes at the owner's 120 fps - a reel run resets between clips, and drains every clip to disk as it plays (W3 S9b). */
const PROBE_FRAME_CAP = 30000
const FALLBACK_GEOMETRY: ProbeGeometry = { rinkHalfL: 100, rinkHalfW: 42.5, benchGates: { home: { x: -26, z: 41 }, away: { x: 26, z: 41 } } }
function newProbeStore(): ProbeStore {
  const st: ProbeStore = {
    frames: [], timers: [], goals: [], cues: [], geometry: null,
    push(f, viewer) {
      st.frames.push({ ...f, viewer })
      if (st.frames.length > PROBE_FRAME_CAP) st.frames.splice(0, st.frames.length - PROBE_FRAME_CAP)
    },
    drain() {
      const out = st.frames
      st.frames = []
      return out
    },
    reset() {
      st.frames = []
      st.timers = []
      st.goals = []
      st.cues = []
    },
  }
  return st
}
/** The game clock along the playback timeline, one sample a playback second (VT evidence labels, W3 S9b). */
function probeClockMapOf(stream: WatchedGame['stream']): Array<[number, number, number]> {
  const bases = periodBases(stream)
  const out: Array<[number, number, number]> = []
  let last = -Infinity
  for (const ev of stream) {
    if (ev.type !== 'frame') continue
    const at = playAbsT(ev, bases)
    if (at - last < 1) continue
    last = at
    out.push([at, ev.period, ev.t])
  }
  return out
}
/** The stream's non-frame events on the viewer's absolute clock, positions in world feet. */
function probeEventsOf(stream: WatchedGame['stream']): VTEvent[] {
  const bases = periodBases(stream)
  const out: VTEvent[] = []
  // the dot each faceoff belongs on, by the stoppage before it (NHL rule 76; VT7)
  const foExp = judgeFaceoffDots(stream).expectations
  let foK = 0
  // W3 S4 (VT15): each side's declared system play, as an event whenever it changes ('-' = none)
  const sysNow = { home: '-', away: '-' }
  for (const ev of stream) {
    if (ev.type === 'frame') {
      for (const side of ['home', 'away'] as const) {
        const lab = (side === 'home' ? ev.homeSystem : ev.awaySystem) ?? '-'
        if (lab !== sysNow[side]) {
          sysNow[side] = lab
          out.push({ type: 'system', absT: playAbsT(ev, bases), actor: side, detail: lab })
        }
      }
      // W3 S6: the free puck bounced off a body since the last frame (a touch for VT18; VT20/21 context)
      if (ev.puckTouch !== undefined) out.push({ type: 'puckTouch', absT: playAbsT(ev, bases) - 1e-3, actor: ev.puckTouch })
      continue
    }
    const absT = playAbsT(ev, bases)
    const e: VTEvent = { type: ev.type, absT }
    switch (ev.type) {
      case 'shot': e.actor = ev.shooter; e.x = ev.from.x * 100; e.z = ev.from.y * 42.5; e.netX = Math.sign(ev.target.x || 1) * 89; if (ev.shotType) e.shotType = ev.shotType; if (ev.windupS !== undefined) e.windupS = ev.windupS; if (ev.speedMph !== undefined) e.speed = ev.speedMph / 0.6818; break
      case 'missedShot': e.actor = ev.shooter; e.x = ev.from.x * 100; e.z = ev.from.y * 42.5; e.netX = Math.sign(ev.target.x || 1) * 89; if (ev.shotType) e.shotType = ev.shotType; if (ev.windupS !== undefined) e.windupS = ev.windupS; if (ev.speedMph !== undefined) e.speed = ev.speedMph / 0.6818; break
      case 'goal': e.actor = ev.scorer; e.scorer = ev.scorer; break
      case 'save': e.actor = ev.goalie; e.rebound = ev.rebound; break
      case 'faceoff': { e.actor = ev.winner; e.x = ev.pos.x * 100; e.z = ev.pos.y * 42.5; if (ev.loser) e.target = ev.loser; const exp = foExp[foK++]; if (exp) e.dot = exp; break }
      case 'hit': e.actor = ev.by; e.target = ev.on; if (ev.knockdown !== undefined) e.knockdown = ev.knockdown; break
      case 'deke': e.actor = ev.by; break
      case 'penalty': e.actor = ev.player; break
      case 'injury': e.actor = ev.player; break
      case 'whistle': if (ev.reason) e.reason = ev.reason; if (ev.detail) e.detail = ev.detail; break
      case 'pokeCheck': e.actor = ev.by; e.success = ev.success; break
      case 'blockedShot': e.actor = ev.blocker; break
      case 'battle': if (ev.winner) e.actor = ev.winner; break
      case 'fight': { e.actor = ev.home; e.target = ev.away; e.x = ev.pos.x * 100; e.z = ev.pos.y * 42.5; const g = ev.beats.find((b) => b.kind === 'grab'); if (g) e.fightGrab = absT + g.at; e.fightSep = absT + ev.separateAt; e.fightBox = absT + ev.boxAt; break }
    }
    out.push(e)
  }
  return out.sort((a, b) => a.absT - b.absT)
}

const replayBadgeStyle: CSSProperties = {
  position: 'absolute', top: 12, left: 14,
  background: 'rgba(255,215,0,0.18)',
  border: '1px solid rgba(255,215,0,0.5)',
  color: '#ffd700', fontWeight: 800,
  fontSize: 11, letterSpacing: 2,
  padding: '3px 10px', borderRadius: 6,
  pointerEvents: 'none', zIndex: 14,
}

const eyesTagStyle: CSSProperties = {
  position: 'absolute', top: 50, left: 14,
  background: 'rgba(8,10,18,0.72)', color: '#fff',
  padding: '5px 12px', borderRadius: 4, borderLeft: '3px solid #ffd700',
  pointerEvents: 'none', zIndex: 13,
  display: 'flex', flexDirection: 'column', gap: 1,
}

// (under the scorebug: in the middle of the picture it covered the faces the whistle cuts to)
const stoppageChipStyle: CSSProperties = {
  position: 'absolute', top: '9.5%', left: '1.6%',
  background: 'rgba(12,18,32,0.88)',
  color: '#fbbf24', fontWeight: 800,
  fontSize: 'clamp(12px, 1.05vw, 24px)', letterSpacing: 2,
  padding: '5px 14px', borderRadius: 2,
  pointerEvents: 'none', zIndex: 13,
  animation: 'fadeIn 0.12s ease',
}

const tickerContainerStyle: CSSProperties = {
  width: 220, flexShrink: 0, background: PANEL,
  borderRadius: 10, border: '1px solid rgba(42,34,64,0.8)',
  display: 'flex', flexDirection: 'column', overflow: 'hidden',
  alignSelf: 'stretch', maxHeight: 280,
}

const tickerHeaderStyle: CSSProperties = {
  padding: '7px 10px',
  borderBottom: '1px solid rgba(42,34,64,0.8)',
  flexShrink: 0,
}

