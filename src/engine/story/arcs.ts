/**
 * Arc Engine — ongoing storylines as first-class state.
 *
 * This is the spine that kills repetitive-news-feed syndrome. Instead of
 * emitting a news item every time something happens, the arc engine tracks
 * multi-game narratives (hot streaks, cinderella runs, rookie races, etc.) and
 * only fires news at meaningful story beats: arc creation, escalation past a
 * tension threshold, and resolution.
 *
 * Design constraints:
 *  - JSON-safe state (no Maps / classes / functions) — embeds in CareerSnapshot.
 *  - All randomness via seeded Rng — no Math.random, no wall-clock.
 *  - Ruleset-aware: draft/trade-deadline existence taken as arguments, not
 *    hardcoded. Pass seasonLength from the caller.
 *  - Returns NewsSeed objects; never pushes news itself.
 *  - Cap at MAX_LIVE_ARCS; evict lowest-tension resolved arcs first.
 */

import type { NewsCategory } from '@domain'
import type { Rng } from '@engine/shared/rng'
import type { ContentVariant } from './contentEngine'
import { renderTemplate, type ContentUse } from './contentEngine'
import { pickFresh, possessive } from './prose'
import {
  BREAKOUT_HOLDS_POOL, BREAKOUT_POOL, BUST_DEEPENS_POOL, BUST_LIFTS_POOL, BUST_POOL, CINDERELLA_ENDS_POOL, CINDERELLA_POOL,
  CLUB_FACTS, COLD_FACTS, COLD_SPELL_POOL, COLLAPSE_ENDS_POOL, COLLAPSE_TEAM_POOL, HOT_FACTS, HOT_STREAK_POOL,
  PACE_COOLS_POOL, ROOKIE_RACE_POOL, SLUMP_BROKEN_POOL, STREAK_SNAPPED_POOL,
} from './arcPools'

/* ─────────────────────────── public types ─────────────────────────── */

export type ArcKind =
  | 'hotStreak'
  | 'coldSpell'
  | 'breakoutSeason'
  | 'bustWatch'
  | 'milestoneWatch'
  | 'feud'
  | 'mentorship'
  | 'tradeRumor'
  | 'contractStandoff'
  | 'cinderellaTeam'
  | 'collapseTeam'
  | 'goalieDuel'
  | 'rookieRace'

export interface ArcBeat {
  day: number
  year: number
  /** One factual line referencing what happened. */
  summary: string
}

export interface Arc {
  id: string
  kind: ArcKind
  actors: {
    playerIds: string[]
    teamIds: string[]
  }
  /** 0–100. Rises as story escalates; drops on resolution. */
  tension: number
  startedDay: number
  startedYear: number
  beats: ArcBeat[]
  status: 'building' | 'peak' | 'resolved'
  /** Human-readable resolution note, set when status becomes 'resolved'. */
  resolution?: string
}

/** Full arcs state — JSON-safe, goes into CareerSnapshot as optional field. */
export interface ArcsState {
  arcs: Arc[]
  /** Monotonically increasing; used to generate stable arc IDs. */
  counter: number
  /** Milestone approaches already told (`${playerId}|${stat}|${milestone}`).
   *  The approach arc can be evicted by the live-arc cap and re-created; this
   *  is what stops "closing in on 100 goals" running four times at 91.
   *  Optional/additive. */
  announced?: string[]
  /** Variant uses when the caller passes no shared ledger. Optional/additive. */
  used?: ContentUse[]
}

/**
 * A news seed returned by tickArcs. The career layer converts these to
 * NewsItem objects (assigning IDs, marking unread, etc.) and pushes them into
 * the inbox. Never pushed here.
 */
export interface NewsSeed {
  category: NewsCategory
  headline: string
  body: string
  playerId?: string
  teamId?: string
  /** A8: how far this beat travels. 'ambient' = speculation, never the inbox;
   *  'ownClub' = league colour, mail only when it is one of your men. */
  reach?: 'ambient' | 'ownClub'
}

/** What the save knows about one man, in the words' own units. */
export interface ArcPlayerFacts {
  /** The club's nickname ('Panthers'), for "the {team}". */
  team?: string
  /** 'centre' | 'winger' | 'defenceman'. */
  pos: string
  age: number
  /** '$5.3 million'. */
  cap: string
  /** Cap hit of $5 million or more. */
  rich: boolean
  /** He can walk this summer. */
  expiring: boolean
  /** Leads his club in points outright. */
  leadsClub: boolean
  /** His last full season in this league (20+ games). */
  last?: { gp: number; pts: number }
  /** Over the run's games: his goals and assists, and the club's record in them. */
  run?: { g: number; a: number; w: number; l: number; /** He played part of it for another club: no club record to give. */ moved?: true }
  /** The game before a drought began: 'a goal' / 'an assist' / 'two points', 'the Rangers', 'Nov 3'. */
  lastPoint?: { what: string; opp: string; date: string }
  /** Tonight: who they played and what he had. */
  opp?: string
  tonight?: string
  /** Minutes a night, last three games and season. */
  toiNow?: number
  toiSeason?: number
}

export interface ArcClubFacts {
  record: string
  points: number
  gamesPlayed: number
  goalsFor: number
  goalsAgainst: number
  /** Signed streak: +3 = three straight wins. */
  streak: number
  topScorer?: { name: string; points: number }
}

/**
 * Per-match-day fact bundle supplied by the career layer to the arc engine.
 *
 * Design: the career already holds all the data; this interface just says
 * which fields the arc engine needs.  The caller populates it after resolving
 * all match results for the day, then calls tickArcs().
 */
export interface ArcInputs {
  day: number
  year: number
  /** The regular season's last match day, in calendar days — for "late season" checks and "days left". */
  seasonLength: number
  /** Games per club in the season (82, 84 from 2026-27, a mod's own), for paces ("on pace for 60 points").
   *  Absent: `seasonLength` (callers that pass one number for both). */
  seasonGames?: number
  /** Results for every game played on this match day. */
  results: Array<{
    teamId: string
    oppId: string
    won: boolean
    goalsFor: number
    goalsAgainst: number
  }>
  /** Per-player line scores for today's games. */
  playerLines: Array<{
    playerId: string
    teamId: string
    goals: number
    assists: number
    points: number
    /** True for forwards playing >=10 minutes — filters "expected producers". */
    isForward: boolean
    /** True when this is a rookie (first full NHL season). */
    isRookie: boolean
    /**
     * Number of consecutive games (including today) in which this player
     * has scored at least one point.  Provided by the career layer when it
     * tracks per-player streaks.  Required for hotStreak new-arc detection.
     */
    consecutivePointGames?: number
    /**
     * Number of consecutive games (including today) this forward has gone
     * without a point.  Required for coldSpell new-arc detection.
     */
    scorelessStreak?: number
  }>
  /** How each team's rank shifted (negative = improved). */
  standingsDelta: Array<{
    teamId: string
    rank: number
    prevRank: number
    /** Pre-season projection; used for cinderella/collapse detection. */
    expectedRank?: number
  }>
  /**
   * Season-to-date totals for a player.
   * The arc engine calls this lazily; the career passes a closure that reads
   * from its playerTotals map.
   */
  seasonTotals: (playerId: string) => {
    goals: number
    assists: number
    points: number
    gamesPlayed: number
  }
  /**
   * Career totals (all seasons combined) — used for milestone detection.
   * Optional: if absent, milestoneWatch arcs are not created.
   */
  careerTotals?: (playerId: string) => {
    goals: number
    points: number
    gamesPlayed: number
  }
  /**
   * Expected-production baseline for breakout/bust detection.
   * Optional: if absent those detectors are skipped.
   */
  expectedPoints?: (playerId: string) => number | undefined

  /**
   * True for the GM's own club and its division rivals: the clubs whose streaks
   * and slumps are worth a post at every rung. Everyone else's run is league
   * news only once it is a long one (STORY-ALIVE pillar 1: cut the volume
   * before deepening the pools). Absent: every club counts as near.
   */
  nearUser?: (teamId: string) => boolean
  /** True for the GM's own club. Absent: whatever {@link nearUser} says. */
  ownClub?: (teamId: string) => boolean
  /**
   * The facts a post about one man may state, read only when a post is written.
   * `run` is the length of the streak or drought (0 for a pace story). Absent
   * facts leave their sentences out; nothing is guessed.
   */
  playerFacts?: (playerId: string, run: number) => ArcPlayerFacts | undefined
  /** The facts a post about one club may state. */
  clubFacts?: (teamId: string) => ArcClubFacts | undefined
  /** The league's rookies, best point total first. Absent: whoever dressed today. */
  topRookies?: () => Array<{ playerId: string; teamId: string }>
  /** The save's shared no-repeat ledger (career.contentLedger). Absent: a private one on the arc state. */
  ledger?: ContentUse[]
  /** Per-player name lookup (for headline text). */
  playerName: (playerId: string) => string
  /** Per-team name lookup. */
  teamName: (teamId: string) => string
}

/* ─────────────────────────── constants ─────────────────────────── */

/** Hard cap on live arcs to keep state size bounded. */
const MAX_LIVE_ARCS = 24

/** Tension thresholds that trigger escalation news. */
const TENSION_THRESHOLD_HIGH = 70
/** A point streak is first worth a post at this length (shorter runs are tracked, not posted). */
const STREAK_NEWS_AT = 7
/** How long a run must be before a post, by how close the club is to the GM:
 *  his own, his division, anyone else (prose audit 2026-12-21: 530 arc posts a
 *  season, most about other clubs' second-liners). */
const HOT_BAR = { own: STREAK_NEWS_AT, near: 12, far: 13 }
const COLD_BAR = { own: 6 }
/** A slump away from the GM's club is news only for a scorer of this rank (points
 *  a game expected of him): in his division a first-liner, elsewhere a star. */
const AWAY_COLD = { near: { bar: 10, expected: 0.8 }, far: { bar: 12, expected: 1.0 } }

/* ─────────────────────────── helpers ─────────────────────────── */

function makeId(counter: number): string {
  return `arc${counter}`
}

function addBeat(arc: Arc, day: number, year: number, summary: string): void {
  arc.beats.push({ day, year, summary })
}

/** How long the run is, as its last line says. The career's box-score count is the one source; the number of beats is only
 *  a stand-in, and in saves from before 2026-12-27 it counts nights off too. */
function runLength(arc: Arc): number {
  const said = arc.beats[arc.beats.length - 1]?.summary.match(/^(?:Game |Point in game )?(\d+)/)
  return said ? Number(said[1]) : arc.beats.length
}

/**
 * Clamp tension to [0, 100] and promote status:
 *   tension > 70 → 'peak'
 *   tension > 0  → 'building'
 */
function setTension(arc: Arc, t: number): void {
  arc.tension = Math.max(0, Math.min(100, t))
  if (arc.status !== 'resolved') {
    arc.status = arc.tension >= TENSION_THRESHOLD_HIGH ? 'peak' : 'building'
  }
}

/** Evict arcs to stay under MAX_LIVE_ARCS cap. Resolved + lowest-tension go first. */
function enforceCapInPlace(state: ArcsState): void {
  if (state.arcs.length <= MAX_LIVE_ARCS) return

  // Sort: resolved first, then by tension ascending within each status group.
  state.arcs.sort((a, b) => {
    const statusScore = (s: Arc['status']): number =>
      s === 'resolved' ? 0 : s === 'building' ? 1 : 2
    const ss = statusScore(a.status) - statusScore(b.status)
    if (ss !== 0) return ss
    return a.tension - b.tension
  })

  state.arcs = state.arcs.slice(state.arcs.length - MAX_LIVE_ARCS)
}

/* ─────────────────────────── public initializer ─────────────────────────── */

export function createInitialArcsState(): ArcsState {
  return { arcs: [], counter: 0 }
}

/* ─────────────────────────── external arc management helpers ─────────────────────────── */

/**
 * Create an arc externally (locker-room, tentpole, trade-rumor modules).
 * Returns the new Arc so callers can reference its id.
 */
export function createArc(
  state: ArcsState,
  kind: ArcKind,
  actors: Arc['actors'],
  summary: string,
  day: number,
  year: number,
): Arc {
  state.counter += 1
  const arc: Arc = {
    id: makeId(state.counter),
    kind,
    actors,
    tension: 30,
    startedDay: day,
    startedYear: year,
    beats: [{ day, year, summary }],
    status: 'building',
  }
  state.arcs.push(arc)
  enforceCapInPlace(state)
  return arc
}

/** Add a beat and adjust tension. */
export function escalateArc(
  state: ArcsState,
  arcId: string,
  beatSummary: string,
  tensionDelta: number,
  day: number,
  year: number,
): Arc | undefined {
  const arc = state.arcs.find(a => a.id === arcId)
  if (!arc || arc.status === 'resolved') return undefined
  addBeat(arc, day, year, beatSummary)
  setTension(arc, arc.tension + tensionDelta)
  return arc
}

/** Mark an arc resolved; sets resolution text and freezes tension. */
export function resolveArc(
  state: ArcsState,
  arcId: string,
  beatSummary: string,
  day: number,
  year: number,
): Arc | undefined {
  const arc = state.arcs.find(a => a.id === arcId)
  if (!arc || arc.status === 'resolved') return undefined
  addBeat(arc, day, year, beatSummary)
  arc.status = 'resolved'
  arc.resolution = beatSummary
  return arc
}

/** Order-independent key for the set of players a relationship arc links. */
function actorKey(playerIds: string[]): string {
  return [...playerIds].sort().join('|')
}

/**
 * Relationship arcs (feud/mentorship) are seeded by events, not game data. If an
 * unresolved arc of the same kind already links the SAME set of players, escalate
 * that one (new beat + tension) instead of spawning a duplicate — so a feud that
 * keeps flaring becomes one intensifying saga, not five parallel copies. Returns
 * the arc that was created or escalated.
 */
export function createOrEscalateRelationshipArc(
  state: ArcsState,
  kind: 'feud' | 'mentorship',
  playerIds: string[],
  teamIds: string[],
  summary: string,
  day: number,
  year: number,
  tensionDelta = 15,
): Arc {
  const key = actorKey(playerIds)
  const existing = state.arcs.find(
    a => a.kind === kind && a.status !== 'resolved' && actorKey(a.actors.playerIds) === key,
  )
  if (existing) {
    escalateArc(state, existing.id, summary, tensionDelta, day, year)
    return existing
  }
  return createArc(state, kind, { playerIds, teamIds }, summary, day, year)
}

/* ─────────────────────────── ordinal helper ─────────────────────────── */

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`
}

/* ───────────────────────── writing a post ─────────────────────
 * The words live in arcPools.ts. A post is a lead plus one or two facts about
 * THIS run (his line in it, the club's record, his last point, his minutes, last
 * season, his contract), all picked through the shared no-repeat ledger.
 */

type Reach3 = 'own' | 'near' | 'far'
function closeness(inputs: ArcInputs, teamId: string): Reach3 {
  if (inputs.ownClub?.(teamId) ?? inputs.nearUser?.(teamId) ?? true) return 'own'
  return inputs.nearUser?.(teamId) ? 'near' : 'far'
}

/** Seeds carry their told-once key until the day's cap is applied; only a post
 *  that survives it is marked as told. */
const TOLD = new WeakMap<NewsSeed, string>()
function pushOnce(state: ArcsState, seeds: NewsSeed[], key: string, seed: () => NewsSeed): void {
  if (state.announced?.includes(key)) return
  const s = seed()
  TOLD.set(s, key)
  seeds.push(s)
}
function markTold(state: ArcsState, key: string): void {
  const told = (state.announced ??= [])
  if (!told.includes(key)) told.push(key)
  if (told.length > 1200) told.splice(0, told.length - 1200)
}

const capFirst = (x: string): string => x.charAt(0).toUpperCase() + x.slice(1)
const goalsAssists = (g: number, a: number): string => {
  const gs = `${g} ${g === 1 ? 'goal' : 'goals'}`
  const as = `${a} ${a === 1 ? 'assist' : 'assists'}`
  return g > 0 && a > 0 ? `${gs} and ${as}` : g > 0 ? gs : as
}

/** Render a lead from `pool`, then `facts` sentences from `factPool`. */
function composePost(
  state: ArcsState, inputs: ArcInputs, args: {
    pool: ContentVariant[]; ctx?: Record<string, string | number | boolean>; key: string
    slots: Record<string, string>
    factPool?: ContentVariant[]; factCtx?: Record<string, boolean>; facts?: number
    /** Fact families the lead already covers (`arc.cf.last`), so nothing is said twice. */
    skip?: string[]
  },
): { headline: string; body: string } {
  const use = { ledger: inputs.ledger ?? (state.used ??= []), year: inputs.year, day: inputs.day }
  const lead = pickFresh(args.pool, args.ctx ?? {}, args.key, args.slots, use)
  const v = lead ?? args.pool[args.pool.length - 1]!
  const out = [renderTemplate(v.text2 ?? '', args.slots)]
  const spent = new Set(args.skip ?? [])
  // A lead that names the date of his last point has told that fact.
  if (/\{since\}/.test(v.text2 ?? '')) spent.add('arc.cf.lp')
  const family = (id: string): string => id.split('.').slice(0, 3).join('.')
  for (let i = 0; i < (args.facts ?? 0); i++) {
    const f = pickFresh((args.factPool ?? []).filter((x) => !spent.has(family(x.id))), args.factCtx ?? {}, `${args.key}|f${i}`, args.slots, use)
    // An unconditional match means nothing about him was eligible.
    if (!f) break
    spent.add(family(f.id))
    out.push(capFirst(renderTemplate(f.text, args.slots)))
  }
  return { headline: capFirst(renderTemplate(v.text, args.slots)), body: out.filter(Boolean).map(capFirst).join(' ') }
}

/** Every slot and flag a post about one man may use. */
function manFacts(inputs: ArcInputs, pid: string, teamId: string, run: number): { slots: Record<string, string>; ctx: Record<string, boolean> } {
  const name = inputs.playerName(pid)
  const team = inputs.teamName(teamId)
  const t = inputs.seasonTotals(pid)
  const games = inputs.seasonGames ?? inputs.seasonLength
  const pace = t.gamesPlayed > 0 ? Math.round((t.points / t.gamesPlayed) * games) : 0
  const slots: Record<string, string> = {
    name, n: String(run), team, namePoss: possessive(name), teamPoss: possessive(team),
    pts: String(t.points), gp: String(t.gamesPlayed), pace: String(pace),
    seasonLine: goalsAssists(t.goals, t.assists), left: `${Math.max(0, games - t.gamesPlayed)} games`,
  }
  if (t.gamesPlayed > run) slots['otherGp'] = String(t.gamesPlayed - run)
  const f = inputs.playerFacts?.(pid, run)
  // Below, a flag is set only where its sentence is true.
  const ctx: Record<string, boolean> = { szn: t.gamesPlayed > run && t.points > 0 }
  if (!f) return { slots, ctx }
  if (f.team) Object.assign(slots, { team: f.team, teamPoss: possessive(f.team) })
  Object.assign(slots, { pos: f.pos, age: String(f.age), cap: f.cap })
  ctx['rich'] = f.rich
  ctx['expiring'] = f.expiring
  ctx['kid'] = f.age <= 21
  ctx['vet'] = f.age >= 34
  ctx['lead'] = f.leadsClub
  ctx['notLead'] = !f.leadsClub && t.gamesPlayed > run
  if (f.last) {
    slots['lastPts'] = String(f.last.pts)
    slots['lastGp'] = String(f.last.gp)
    ctx['last'] = f.last.pts >= 25
    ctx['pastLast'] = t.points > f.last.pts
    ctx['belowLast'] = t.points < f.last.pts
    const lastPace = f.last.pts / f.last.gp
    const nowPace = t.gamesPlayed > 0 ? t.points / t.gamesPlayed : 0
    ctx['careerYear'] = nowPace >= lastPace * 1.25
    ctx['downYear'] = nowPace <= lastPace * 0.75
  }
  if (f.run) {
    slots['runLine'] = goalsAssists(f.run.g, f.run.a)
    if (!f.run.moved) slots['runRec'] = `${f.run.w}-${f.run.l}`
    ctx['line'] = f.run.g + f.run.a > 0
    ctx['won'] = !f.run.moved && f.run.w >= f.run.l + 2
    ctx['lost'] = !f.run.moved && f.run.l >= f.run.w + 2
  }
  if (f.lastPoint) {
    Object.assign(slots, { lpWhat: f.lastPoint.what, lpOpp: f.lastPoint.opp, lpOppCap: capFirst(f.lastPoint.opp), since: f.lastPoint.date })
    ctx['lastPoint'] = true
  }
  if (f.opp) Object.assign(slots, { opp: f.opp, oppCap: capFirst(f.opp) })
  if (f.tonight) Object.assign(slots, { tonight: f.tonight, tonightCap: capFirst(f.tonight) })
  if (f.toiNow !== undefined && f.toiSeason !== undefined && t.gamesPlayed >= 10) {
    const now = Math.round(f.toiNow)
    const szn = Math.round(f.toiSeason)
    slots['toiNow'] = String(now)
    slots['toiSzn'] = String(szn)
    // From four minutes a night to one is a fringe man's noise, not a benching.
    ctx['toiUp'] = now >= szn + 2 && now >= 10
    ctx['toiDown'] = now <= szn - 2 && szn >= 10
    ctx['toiSame'] = Math.abs(now - szn) <= 1 && now >= 16
  }
  return { slots, ctx }
}

/** A streak that ended, a slump that broke: the pools name the opponent, so
 *  without one the plain sentence stands in. */
const SNAP_PLAIN: ContentVariant[] = [{ id: 'arc.snap.plain', text: `{namePoss} {n}-game point streak is over`, text2: `{name} was held without a point.` }]
const UNSLUMP_PLAIN: ContentVariant[] = [{ id: 'arc.unslump.plain', text: `{name} breaks a {n}-game slump`, text2: `{name} is back on the scoresheet.` }]

/* ─────────────────────────── detector: hot streak ───────────────────────────
 * hotStreak: a player has a point in consecutive games (tracked from 5 for a
 * star, 8 for anyone else; posted at HOT_BAR). Resolved when he is held off.
 */

/** The season game a run began on: the same number every night the run lasts. */
function runStart(inputs: ArcInputs, pid: string, run: number): number {
  return inputs.seasonTotals(pid).gamesPlayed - run
}

function postHotStreak(state: ArcsState, inputs: ArcInputs, seeds: NewsSeed[], pid: string, tid: string, streak: number, second: boolean): void {
  const from = runStart(inputs, pid, streak)
  pushOnce(state, seeds, `${second ? 'hot2' : 'hot'}|${pid}|${inputs.year}|${from}`, () => {
    const { slots, ctx } = manFacts(inputs, pid, tid, streak)
    const beat = composePost(state, inputs, {
      pool: HOT_STREAK_POOL, ctx: { n: streak }, key: `hot|${pid}|${inputs.year}|${streak}`, slots,
      factPool: HOT_FACTS, factCtx: ctx, facts: 2,
    })
    // A8: every producer in a 32-team league runs hot at some point. Yours
    // is mail; the other 700 are the Feed's business.
    return { category: 'league', ...beat, playerId: pid, ...(tid ? { teamId: tid } : {}), reach: 'ownClub' }
  })
}

function postColdSpell(state: ArcsState, inputs: ArcInputs, seeds: NewsSeed[], pid: string, tid: string, games: number, second: boolean): void {
  const from = runStart(inputs, pid, games)
  pushOnce(state, seeds, `${second ? 'cold2' : 'cold'}|${pid}|${inputs.year}|${from}`, () => {
    const { slots, ctx } = manFacts(inputs, pid, tid, games)
    const beat = composePost(state, inputs, {
      pool: COLD_SPELL_POOL, ctx: { n: games }, key: `cold|${pid}|${inputs.year}|${games}`, slots,
      factPool: COLD_FACTS, factCtx: ctx, facts: 2,
    })
    return { category: 'league', ...beat, playerId: pid, ...(tid ? { teamId: tid } : {}), reach: 'ownClub' }
  })
}

function detectHotStreak(
  state: ArcsState,
  inputs: ArcInputs,
  seeds: NewsSeed[],
): void {
  // Build per-player game-by-game point flags from today's lines.
  const scorersToday = new Set(
    inputs.playerLines
      .filter(pl => pl.points > 0)
      .map(pl => pl.playerId),
  )

  // Find existing hotStreak arcs.
  const existing = state.arcs.filter(
    a => a.kind === 'hotStreak' && a.status !== 'resolved',
  )

  const handled = new Set<string>()

  for (const arc of existing) {
    const pid = arc.actors.playerIds[0]
    if (!pid) continue
    handled.add(pid)
    // His club was off, or he sat out: a run neither grows nor ends on a night he did not play.
    const pl = inputs.playerLines.find(p => p.playerId === pid)
    if (!pl) continue

    if (!scorersToday.has(pid)) {
      // Streak broken — resolve. Only a genuinely long run earns a "snapped"
      // story; quiet resolution otherwise keeps the feed signal-dense.
      const streak = runLength(arc)
      const summary = `Streak ends at ${streak} games`
      addBeat(arc, inputs.day, inputs.year, summary)
      arc.status = 'resolved'
      arc.resolution = summary
      // The end is news only when the run itself was: his start is the key.
      const tid = arc.actors.teamIds[0] ?? ''
      const from = runStart(inputs, pid, streak + 1)
      const wasNews = state.announced?.some(k => k === `hot|${pid}|${inputs.year}|${from}` || k === `hot2|${pid}|${inputs.year}|${from}`) ?? false
      if (closeness(inputs, tid) === 'own' ? streak >= HOT_BAR.own : wasNews && streak >= HOT_BAR.far) {
        pushOnce(state, seeds, `hotEnd|${pid}|${inputs.year}|${from}`, () => {
          const { slots, ctx } = manFacts(inputs, pid, tid, streak)
          const beat = composePost(state, inputs, {
            pool: slots['opp'] ? STREAK_SNAPPED_POOL : SNAP_PLAIN, ctx: { n: streak }, key: `snap|${pid}|${inputs.year}|${from}`, slots,
            factPool: HOT_FACTS.filter(f => /^arc\.hf\.(line|win|lost|lead|szn)\./.test(f.id)), factCtx: ctx, facts: 1,
          })
          return { category: 'league', ...beat, playerId: pid, reach: 'ownClub' }
        })
      }
    } else {
      // Streak continues.
      const streak = pl.consecutivePointGames || runLength(arc) + 1
      const summary = `${ordinal(streak)} straight game with a point`
      addBeat(arc, inputs.day, inputs.year, summary)

      const prevTension = arc.tension
      // Tension climbs: +8 per game, capped at 95.
      setTension(arc, Math.min(95, arc.tension + 8))

      // A run is news when it reaches the bar for that club, then once more if a
      // run at the GM's own club turns into a long one. Each rung is told once per
      // run: the live-arc cap evicts and re-creates arcs, and a re-created run used
      // to post itself again every night (2026-12-21).
      const tid = pl.teamId
      const near = closeness(inputs, tid)
      const longRung = near === 'own' && streak > STREAK_NEWS_AT && prevTension < TENSION_THRESHOLD_HIGH && arc.tension >= TENSION_THRESHOLD_HIGH
      if (streak === HOT_BAR[near] || longRung) postHotStreak(state, inputs, seeds, pid, tid, streak, longRung)
    }
  }

  // Check for new streaks starting (arc created at exactly 4 games).
  // We track streak length via seasonTotals — approximation: if a player
  // scored today and has no existing arc, we detect new 4+ streaks by
  // checking that this is their 4th straight game with points. Since we
  // don't have per-game history in inputs, we create an arc with 4 beats
  // pre-populated when a player explicitly enters with a 4-game run.
  // The caller is expected to call tickArcs every match day, so existing
  // arcs track ongoing streaks. For cold-start or newly qualifying players
  // the caller may pass `hotStreakSeed` via playerLines (see below).
  //
  // We use the consec field if provided; otherwise fall back to a heuristic
  // (points/gamesPlayed ratio check is too noisy — just skip new detection
  // when no explicit streak length is provided).
  for (const pl of inputs.playerLines) {
    if (handled.has(pl.playerId)) continue
    const streak = pl.consecutivePointGames ?? 0
    if (!pl.points) continue
    // A heater is only a story when it is unusual: prominent scorers earn an
    // arc at 5 straight, anyone else needs 8. Without this, a quarter of the
    // league is "on fire" at any given moment and the feed becomes noise.
    const expected = inputs.expectedPoints?.(pl.playerId)
    const threshold = expected !== undefined && expected >= 0.55 ? 5 : 8
    if (streak < threshold) continue

    state.counter += 1
    const arc: Arc = {
      id: makeId(state.counter),
      kind: 'hotStreak',
      actors: { playerIds: [pl.playerId], teamIds: [pl.teamId] },
      tension: 30 + Math.min(40, (streak - 4) * 6),
      startedDay: inputs.day - (streak - 1),
      startedYear: inputs.year,
      beats: [],
      status: 'building',
    }
    for (let i = streak - 1; i >= 0; i--) {
      arc.beats.push({
        day: inputs.day - i,
        year: inputs.year,
        summary: i === 0 ? `${ordinal(streak)} straight game with a point` : `Point in game ${streak - i}`,
      })
    }
    if (arc.tension >= TENSION_THRESHOLD_HIGH) arc.status = 'peak'
    state.arcs.push(arc)
    handled.add(pl.playerId)

    // Tracked from 5 (stars) or 8 (others), but only posted once it is a real run.
    if (streak < HOT_BAR[closeness(inputs, pl.teamId)]) continue
    postHotStreak(state, inputs, seeds, pl.playerId, pl.teamId, streak, false)
  }

  enforceCapInPlace(state)
}

/* ─────────────────────────── detector: cold spell ─────────────────────────── */

/**
 * coldSpell: a top-6 forward goes 6+ games without a point.
 * Uses isForward flag and a passed-in scorelessStreak.
 */
function coldBar(inputs: ArcInputs, pid: string, near: Reach3): number {
  if (near === 'own') return COLD_BAR.own
  const rule = AWAY_COLD[near]
  return (inputs.expectedPoints?.(pid) ?? 0) >= rule.expected ? rule.bar : Infinity
}

function detectColdSpell(
  state: ArcsState,
  inputs: ArcInputs,
  seeds: NewsSeed[],
): void {
  const existing = state.arcs.filter(
    a => a.kind === 'coldSpell' && a.status !== 'resolved',
  )
  const handled = new Set<string>()

  for (const arc of existing) {
    const pid = arc.actors.playerIds[0]
    if (!pid) continue
    handled.add(pid)

    // A night off is not a game without a point (2026-12-27: a story said 17 games where the box scores said 14).
    const pl = inputs.playerLines.find(p => p.playerId === pid)
    if (!pl) continue

    if (pl.points > 0) {
      const drought = runLength(arc)
      const summary = `Ended ${drought}-game drought with a point`
      addBeat(arc, inputs.day, inputs.year, summary)
      arc.status = 'resolved'
      arc.resolution = summary
      // The slump that breaks is a post at the GM's own club, and only when the
      // slump was one.
      const tid = arc.actors.teamIds[0] ?? ''
      if (closeness(inputs, tid) !== 'own') continue
      const from = runStart(inputs, pid, drought + 1)
      pushOnce(state, seeds, `coldEnd|${pid}|${inputs.year}|${from}`, () => {
        const { slots, ctx } = manFacts(inputs, pid, tid, drought)
        const beat = composePost(state, inputs, {
          pool: slots['opp'] && slots['tonight'] ? SLUMP_BROKEN_POOL : UNSLUMP_PLAIN, key: `unslump|${pid}|${inputs.year}|${from}`, slots,
          factPool: COLD_FACTS.filter(f => /^arc\.cf\.(last|szn)\.[ab]$/.test(f.id) && f.id !== 'arc.cf.szn.b'), factCtx: ctx, facts: 1,
        })
        // A8: the league's slumps end every week; yours is mail.
        return { category: 'league', ...beat, playerId: pid, ...(tid ? { teamId: tid } : {}), reach: 'ownClub' }
      })
    } else {
      const games = pl.scorelessStreak || runLength(arc) + 1
      const summary = `${games} games in a row without a point`
      addBeat(arc, inputs.day, inputs.year, summary)
      const prevTension = arc.tension
      setTension(arc, Math.min(95, arc.tension + 7))
      const tid = pl.teamId
      // Once at the bar for that club, and once more when a slump at the GM's own
      // club turns long.
      const near = closeness(inputs, tid)
      const longRung = near === 'own' && prevTension < TENSION_THRESHOLD_HIGH && arc.tension >= TENSION_THRESHOLD_HIGH
      if (games === coldBar(inputs, pid, near) || longRung) postColdSpell(state, inputs, seeds, pid, tid, games, longRung)
    }
  }

  // New cold spells: check scorelessStreak field on playerLines. Only
  // PROMINENT scorers qualify — a fourth-liner going six games without a
  // point is not a story, and without this gate the feed drowns in droughts.
  for (const pl of inputs.playerLines) {
    if (handled.has(pl.playerId)) continue
    if (!pl.isForward) continue
    const expected = inputs.expectedPoints?.(pl.playerId)
    if (expected === undefined || expected < 0.55) continue
    const drought = pl.scorelessStreak ?? 0
    if (drought < 6) continue

    state.counter += 1
    const arc: Arc = {
      id: makeId(state.counter),
      kind: 'coldSpell',
      actors: { playerIds: [pl.playerId], teamIds: [pl.teamId] },
      tension: 35 + Math.min(35, (drought - 6) * 5),
      startedDay: inputs.day - (drought - 1),
      startedYear: inputs.year,
      beats: [],
      status: 'building',
    }
    for (let i = drought - 1; i >= 0; i--) {
      arc.beats.push({
        day: inputs.day - i,
        year: inputs.year,
        summary: `Game ${drought - i} without a point`,
      })
    }
    if (arc.tension >= TENSION_THRESHOLD_HIGH) arc.status = 'peak'
    state.arcs.push(arc)
    handled.add(pl.playerId)

    if (drought >= coldBar(inputs, pl.playerId, closeness(inputs, pl.teamId))) postColdSpell(state, inputs, seeds, pl.playerId, pl.teamId, drought, false)
  }

  enforceCapInPlace(state)
}

/* ─────────────────────────── detector: breakout / bust ─────────────────────────── */

const BREAKOUT_GAMES_MIN = 15
const BREAKOUT_PACE_MULTIPLIER = 1.4
const BUST_PACE_MULTIPLIER = 0.55

/** The second chapter of a pace story. Only the GM's own men get one. */
function postPace(
  state: ArcsState, inputs: ArcInputs, seeds: NewsSeed[], arc: Arc,
  what: 'holds' | 'cools' | 'deepens' | 'lifts', pool: ContentVariant[], factPool: ContentVariant[],
): void {
  const pid = arc.actors.playerIds[0]
  const tid = arc.actors.teamIds[0] ?? ''
  if (!pid || closeness(inputs, tid) !== 'own') return
  pushOnce(state, seeds, `${what}|${pid}|${inputs.year}`, () => {
    const { slots, ctx } = manFacts(inputs, pid, tid, 0)
    const skip = ['arc.hf.szn', 'arc.cf.szn', 'arc.hf.lead']
    return {
      category: 'league', ...composePost(state, inputs, { pool, key: `${what}|${pid}|${inputs.year}`, slots, factPool, factCtx: ctx, facts: 1, skip }),
      playerId: pid, ...(tid ? { teamId: tid } : {}), reach: 'ownClub',
    }
  })
}

function detectBreakoutBust(
  state: ArcsState,
  inputs: ArcInputs,
  seeds: NewsSeed[],
): void {
  if (!inputs.expectedPoints) return

  const existingBreakout = new Set(
    state.arcs
      .filter(a => a.kind === 'breakoutSeason' && a.status !== 'resolved')
      .flatMap(a => a.actors.playerIds),
  )
  const existingBust = new Set(
    state.arcs
      .filter(a => a.kind === 'bustWatch' && a.status !== 'resolved')
      .flatMap(a => a.actors.playerIds),
  )

  // Check escalation / resolution on existing arcs.
  for (const arc of state.arcs.filter(
    a => (a.kind === 'breakoutSeason' || a.kind === 'bustWatch') && a.status !== 'resolved',
  )) {
    const pid = arc.actors.playerIds[0]
    if (!pid) continue
    const totals = inputs.seasonTotals(pid)
    if (totals.gamesPlayed < BREAKOUT_GAMES_MIN) continue

    const expected = inputs.expectedPoints(pid)
    if (expected === undefined) continue
    // expectedPoints is PER GAME; pace is a full-season projection, so scale the
    // expectation to a season total before comparing or displaying the two.
    const expectedSeason = expected * (inputs.seasonGames ?? inputs.seasonLength)
    const pace = totals.gamesPlayed > 0
      ? (totals.points / totals.gamesPlayed) * (inputs.seasonGames ?? inputs.seasonLength)
      : 0

    if (arc.kind === 'breakoutSeason') {
      if (pace < expectedSeason * 1.2) {
        // Pace has regressed to normal — resolve.
        const summary = `Production pace normalized — breakout slowed`
        addBeat(arc, inputs.day, inputs.year, summary)
        arc.status = 'resolved'
        arc.resolution = summary
        postPace(state, inputs, seeds, arc, 'cools', PACE_COOLS_POOL, HOT_FACTS)
      } else {
        const prevTension = arc.tension
        setTension(arc, Math.min(95, arc.tension + 5))
        const summary = `On pace for ${Math.round(pace)} points (expected ${Math.round(expectedSeason)})`
        addBeat(arc, inputs.day, inputs.year, summary)
        if (prevTension < TENSION_THRESHOLD_HIGH && arc.tension >= TENSION_THRESHOLD_HIGH) {
          postPace(state, inputs, seeds, arc, 'holds', BREAKOUT_HOLDS_POOL, HOT_FACTS)
        }
      }
    } else {
      // bustWatch
      if (pace > expectedSeason * 0.75) {
        const summary = `Production recovering — bust watch lifted`
        addBeat(arc, inputs.day, inputs.year, summary)
        arc.status = 'resolved'
        arc.resolution = summary
        postPace(state, inputs, seeds, arc, 'lifts', BUST_LIFTS_POOL, HOT_FACTS)
      } else {
        const prevTension = arc.tension
        setTension(arc, Math.min(95, arc.tension + 5))
        const summary = `On pace for ${Math.round(pace)} points (expected ${Math.round(expectedSeason)})`
        addBeat(arc, inputs.day, inputs.year, summary)
        if (prevTension < TENSION_THRESHOLD_HIGH && arc.tension >= TENSION_THRESHOLD_HIGH) {
          postPace(state, inputs, seeds, arc, 'deepens', BUST_DEEPENS_POOL, COLD_FACTS)
        }
      }
    }
  }

  // New breakout/bust — scan all players in today's lines.
  const playersInGame = new Set(inputs.playerLines.map(pl => pl.playerId))
  for (const pid of playersInGame) {
    if (existingBreakout.has(pid) || existingBust.has(pid)) continue
    const totals = inputs.seasonTotals(pid)
    if (totals.gamesPlayed < BREAKOUT_GAMES_MIN) continue
    // One breakout and one slow-start story per man per season. A pace that
    // hovers at the line resolved the arc and re-created it every few games,
    // and the stable pick told the same line each time (writing pass
    // 2026-12-21: one breakout headline 19 times in a season).
    const told = (state.announced ??= [])

    const expected = inputs.expectedPoints?.(pid)
    if (expected === undefined || expected <= 0) continue
    // expectedPoints is PER GAME; scale to a season total to meet the pace.
    const expectedSeason = expected * (inputs.seasonGames ?? inputs.seasonLength)
    const pace = (totals.points / totals.gamesPlayed) * (inputs.seasonGames ?? inputs.seasonLength)
    const pl = inputs.playerLines.find(p => p.playerId === pid)
    // pl is always found since pid comes from playerLines; teamId is always string.
    const teamId: string | undefined = pl?.teamId

    if (pace >= expectedSeason * BREAKOUT_PACE_MULTIPLIER) {
      const toldKey = `breakout|${pid}|${inputs.year}`
      if (told.includes(toldKey)) continue
      markTold(state, toldKey)
      state.counter += 1
      const arc: Arc = {
        id: makeId(state.counter),
        kind: 'breakoutSeason',
        actors: { playerIds: [pid], teamIds: teamId !== undefined ? [teamId] : [] },
        tension: 40,
        startedDay: inputs.day,
        startedYear: inputs.year,
        beats: [
          {
            day: inputs.day,
            year: inputs.year,
            summary: `On pace for ${Math.round(pace)} points — ${Math.round((pace / expectedSeason - 1) * 100)}% above expectations`,
          },
        ],
        status: 'building',
      }
      state.arcs.push(arc)
      // Outside his own club and division a breakout is league news only when it is
      // a big one.
      const near = closeness(inputs, teamId ?? '')
      if (pace < (near === 'own' ? 30 : near === 'near' ? 50 : 75)) continue
      // Nobody "breaks out" on fewer points than he had last year.
      const { slots, ctx } = manFacts(inputs, pid, teamId ?? '', 0)
      if (ctx['last'] && !ctx['careerYear']) continue
      const beat = composePost(state, inputs, {
        pool: BREAKOUT_POOL, ctx, key: `breakout|${pid}|${inputs.year}`, slots,
        factPool: HOT_FACTS, factCtx: ctx, facts: 1, skip: ['arc.hf.szn', 'arc.hf.up', 'arc.hf.last', 'arc.hf.kid', 'arc.hf.vet'],
      })
      // A8: a breakout elsewhere in the league is the Feed's story.
      seeds.push({ category: 'league', ...beat, playerId: pid, ...(teamId !== undefined ? { teamId } : {}), reach: 'ownClub' })
    } else if (pace <= expectedSeason * BUST_PACE_MULTIPLIER) {
      const toldKey = `bust|${pid}|${inputs.year}`
      if (told.includes(toldKey)) continue
      markTold(state, toldKey)
      state.counter += 1
      const arc: Arc = {
        id: makeId(state.counter),
        kind: 'bustWatch',
        actors: { playerIds: [pid], teamIds: teamId !== undefined ? [teamId] : [] },
        tension: 40,
        startedDay: inputs.day,
        startedYear: inputs.year,
        beats: [
          {
            day: inputs.day,
            year: inputs.year,
            summary: `On pace for only ${Math.round(pace)} points — ${Math.round((1 - pace / expectedSeason) * 100)}% below expectations`,
          },
        ],
        status: 'building',
      }
      state.arcs.push(arc)
      // A slow start is news at the GM's own club, in his division for a man with a
      // name, and elsewhere only for a star (prose audit 2026-12-21: 130 a season).
      const near = closeness(inputs, teamId ?? '')
      if (expectedSeason < (near === 'own' ? 30 : near === 'near' ? 60 : 90)) continue
      const { slots, ctx } = manFacts(inputs, pid, teamId ?? '', 0)
      const beat = composePost(state, inputs, {
        pool: BUST_POOL, ctx, key: `bust|${pid}|${inputs.year}`, slots,
        factPool: COLD_FACTS, factCtx: ctx, facts: 1, skip: ['arc.cf.szn', 'arc.cf.last', 'arc.cf.kid'],
      })
      // A8: two dozen players league-wide start slowly every season. Yours is mail.
      seeds.push({ category: 'league', ...beat, playerId: pid, ...(teamId !== undefined ? { teamId } : {}), reach: 'ownClub' })
    }
  }

  enforceCapInPlace(state)
}

/* ─────────────────────────── detector: milestone watch ─────────────────────────── */

/**
 * The ladders are MARQUEE ONLY, and they match the career layer's rung for rung
 * (Career.GOAL_MILES / POINT_MILES / GAME_MILES). Two consequences, both
 * deliberate: a chase we start is a chase the game finishes with a headline,
 * and "reaches 50 career points" — a number a depth forward passes in his
 * second year — never reaches anyone's inbox again.
 *
 * Careers are now counted from a player's REAL record, imported seasons and
 * all, so these rungs are crossed by the men who have actually earned them.
 */
const GOAL_MILESTONES = [100, 200, 300, 400, 500, 600, 700, 800]
/** Points accumulate ~2.5× faster than goals, so the points ladder is coarser. */
const POINT_MILESTONES = [500, 1000, 1250, 1500, 1750, 2000]
/** Games-played is a coarser, marquee-only ladder (ironman markers) — a 100th
 *  game isn't news, but a 500th / 1000th is. */
const GAMES_MILESTONES = [500, 1000, 1500]
const MILESTONE_APPROACH_WINDOW = 10

/**
 * The approach to a career milestone, by stat and distance (2026-12-20). One
 * fixed sentence used to carry every approach (85 a season in the prose audit),
 * said "1 more goals", and promised "within the next few games" to a man nine
 * goals short. Every line here states only the count and the gap.
 * Slots: {name} {namePoss} {team} {milestone} {current} {gap} ("9 more goals" / "one more goal") {stat} {statOne} {bare} ("nine goals")
 */
const MILESTONE_APPROACH_POOL: ContentVariant[] = [
  { id: 'ms.goals.one.a', conditions: { stat: 'goals', band: 'one' },
    text: `Next goal is number {milestone} for {name}`,
    text2: `{name} sits on {current} career goals. One more and he has {milestone}.` },
  { id: 'ms.goals.one.b', conditions: { stat: 'goals', band: 'one' },
    text: `{name} is one goal from {milestone}`,
    text2: `{current} career goals for {name}. The next one is a round number, and the {team} would like it at home.` },
  { id: 'ms.goals.one.c', conditions: { stat: 'goals', band: 'one' },
    text: `{name}, {current} and waiting`,
    text2: `He'll take it off a shin pad. One more goal is {milestone} for his career.` },
  { id: 'ms.goals.close.a', conditions: { stat: 'goals', band: 'close' },
    text: `{name} is {bare} from {milestone}`,
    text2: `{name} has {current} career goals and needs {gap}.` },
  { id: 'ms.goals.close.b', conditions: { stat: 'goals', band: 'close' },
    text: `{milestone} goals within reach for {name}`,
    text2: `At {current} career goals, {name} needs {gap} to reach {milestone}.` },
  { id: 'ms.goals.close.c', conditions: { stat: 'goals', band: 'close' },
    text: `{name} has {milestone} goals in his sights`,
    text2: `{current} so far in his career. He could do the rest in one good night.` },
  { id: 'ms.goals.far.a', conditions: { stat: 'goals', band: 'far' },
    text: `{name} closing in on {milestone} career goals`,
    text2: `{name} has {current}, and {gap} would make it {milestone}.` },
  { id: 'ms.goals.far.b', conditions: { stat: 'goals', band: 'far' },
    text: `{milestone} goals in sight for {name}`,
    text2: `{current} career goals for {name}. {milestone} is {bare} away.` },
  { id: 'ms.goals.far.c', conditions: { stat: 'goals', band: 'far' },
    text: `{name} is into the last ten before {milestone}`,
    text2: `He has {current} career goals. The {team} will keep the puck when {gap} have gone in.` },
  { id: 'ms.goals.far.d', conditions: { stat: 'goals', band: 'far' },
    text: `Goal {milestone} is coming up for {name}`,
    text2: `{bare} to go. He's on {current}.` },
  { id: 'ms.goals.far.e', conditions: { stat: 'goals', band: 'far' },
    text: `Keep a count on {name}`,
    text2: `He has {current} career goals, which leaves {gap} to {milestone}.` },
  { id: 'ms.points.one.a', conditions: { stat: 'points', band: 'one' },
    text: `{name} is one point from {milestone}`,
    text2: `{current} career points for {name}. A goal or an assist gets him to {milestone}.` },
  { id: 'ms.points.one.b', conditions: { stat: 'points', band: 'one' },
    text: `Point number {milestone} is next for {name}`,
    text2: `{name} has {current} career points. The next one makes {milestone}.` },
  { id: 'ms.points.one.c', conditions: { stat: 'points', band: 'one' },
    text: `One more point for {name}`,
    text2: `A second assist would do. He's on {current}, and {milestone} is next.` },
  { id: 'ms.points.close.a', conditions: { stat: 'points', band: 'close' },
    text: `{name} is {bare} from {milestone}`,
    text2: `{name} has {current} career points and needs {gap} for {milestone}.` },
  { id: 'ms.points.close.b', conditions: { stat: 'points', band: 'close' },
    text: `{milestone} points within reach for {name}`,
    text2: `{gap} for {name} and {milestone} career points is done. He sits on {current}.` },
  { id: 'ms.points.close.c', conditions: { stat: 'points', band: 'close' },
    text: `{name} is nearly at {milestone}`,
    text2: `He has {current} career points, {bare} short.` },
  { id: 'ms.points.far.a', conditions: { stat: 'points', band: 'far' },
    text: `{name} closing in on {milestone} career points`,
    text2: `{name} has {current} career points, {bare} short of {milestone}.` },
  { id: 'ms.points.far.b', conditions: { stat: 'points', band: 'far' },
    text: `{milestone} points in sight for {name}`,
    text2: `{current} career points for {name}; {milestone} is {bare} away.` },
  { id: 'ms.points.far.c', conditions: { stat: 'points', band: 'far' },
    text: `{namePoss} road to {milestone} points`,
    text2: `It's down to {bare}. He has {current}.` },
  { id: 'ms.points.far.d', conditions: { stat: 'points', band: 'far' },
    text: `Point {milestone} is coming up for {name}`,
    text2: `He's on {current} for his career and needs {gap}.` },
  { id: 'ms.points.far.e', conditions: { stat: 'points', band: 'far' },
    text: `{name}, {bare} from a big number`,
    text2: `{milestone} career points is the number. He has {current} of them.` },
  { id: 'ms.games.one.a', conditions: { stat: 'games', band: 'one' },
    text: `{name} plays game {milestone} next`,
    text2: `{name} has {current} career games. The next time he dresses for the {team}, it is {milestone}.` },
  { id: 'ms.games.one.b', conditions: { stat: 'games', band: 'one' },
    text: `Game {milestone} is next for {name}`,
    text2: `{current} games played. The {team} will mark the next one.` },
  { id: 'ms.games.one.c', conditions: { stat: 'games', band: 'one' },
    text: `One more game for {name}`,
    text2: `He's at {current}. Put him in the lineup and it's {milestone}.` },
  { id: 'ms.games.close.a', conditions: { stat: 'games', band: 'close' },
    text: `{name} is {bare} from {milestone}`,
    text2: `{name} has played {current} career games. {milestone} is {bare} away if he stays in the lineup.` },
  { id: 'ms.games.close.b', conditions: { stat: 'games', band: 'close' },
    text: `{milestone} career games coming up for {name}`,
    text2: `{name} is at {current} games played, {bare} short of {milestone}.` },
  { id: 'ms.games.close.c', conditions: { stat: 'games', band: 'close' },
    text: `Game {milestone} is close for {name}`,
    text2: `{current} played. {gap} in the lineup and he's there.` },
  { id: 'ms.games.far.a', conditions: { stat: 'games', band: 'far' },
    text: `{name} closing in on {milestone} career games`,
    text2: `{name} has played {current} games, and {gap} would make it {milestone}.` },
  { id: 'ms.games.far.b', conditions: { stat: 'games', band: 'far' },
    text: `{milestone} games in sight for {name}`,
    text2: `{current} career games for {name}. {milestone} is {bare} off, if he stays healthy and in the lineup.` },
  { id: 'ms.games.far.c', conditions: { stat: 'games', band: 'far' },
    text: `Game {milestone} is on the calendar for {name}`,
    text2: `He has played {current}. {gap} in the lineup and he's there.` },
  { id: 'ms.games.far.d', conditions: { stat: 'games', band: 'far' },
    text: `{name} has {bare} to go to {milestone}`,
    text2: `He's played {current} in this league. The {team} have time to plan something.` },
  { id: 'ms.games.far.e', conditions: { stat: 'games', band: 'far' },
    text: `Start planning the night for {name}`,
    text2: `He's {bare} from career game {milestone}.` },
]
const STAT_ONE: Record<string, string> = { goals: 'goal', points: 'point', games: 'game' }
const NUM_WORD = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']

function nearestMilestone(
  current: number,
  numbers: number[] = GOAL_MILESTONES,
  window = MILESTONE_APPROACH_WINDOW,
): number | null {
  for (const m of [...numbers].sort((a, b) => a - b)) {
    if (current < m && m - current <= window) return m
    if (current >= m && current - m < window) return m
  }
  return null
}

function detectMilestone(
  state: ArcsState,
  inputs: ArcInputs,
  seeds: NewsSeed[],
): void {
  if (!inputs.careerTotals) return

  const existingMilestoneIds = new Set(
    state.arcs
      .filter(a => a.kind === 'milestoneWatch' && a.status !== 'resolved')
      .flatMap(a => a.actors.playerIds),
  )

  for (const pl of inputs.playerLines) {
    const ct = inputs.careerTotals(pl.playerId)
    const name = inputs.playerName(pl.playerId)

    // Goals milestone.
    const goalMilestone = nearestMilestone(ct.goals)
    // Points milestone (its own, coarser ladder).
    const pointsMilestone = nearestMilestone(ct.points, POINT_MILESTONES)
    // Games-played milestone (ironman markers) — coarser ladder.
    const gamesMilestone = nearestMilestone(ct.gamesPlayed, GAMES_MILESTONES)

    for (const [stat, milestone, currentVal] of [
      ['goals', goalMilestone, ct.goals],
      ['points', pointsMilestone, ct.points],
      ['games', gamesMilestone, ct.gamesPlayed],
    ] as Array<[string, number | null, number]>) {
      if (!milestone) continue

      const matchesMilestone = (a: Arc): boolean =>
        a.kind === 'milestoneWatch' &&
        a.actors.playerIds[0] === pl.playerId &&
        (a.beats[0]?.summary.includes(`${milestone} career ${stat}`) ?? false)
      const existingArc = state.arcs.find(a => a.status !== 'resolved' && matchesMilestone(a))
      // Any arc for this exact milestone, resolved or not — the fired-marker guard
      // so a "just crossed" headline can't re-announce every game past the mark.
      const anyMilestoneArc = state.arcs.find(matchesMilestone)

      if (currentVal >= milestone) {
        // Hit the milestone — resolve the arc. The CROSSING itself is announced
        // by the career layer (Career.emitCareerMilestones), which shares these
        // rungs and applies the scope rule — your own men at every tier, the
        // rest of the league only for the historic ones. Announcing it here too
        // put the same milestone in the inbox twice.
        if (existingArc) {
          const summary = `Reached ${milestone} career ${stat}`
          addBeat(existingArc, inputs.day, inputs.year, summary)
          existingArc.status = 'resolved'
          existingArc.resolution = summary
          existingArc.tension = 100
        } else if (currentVal - milestone < 5 && !anyMilestoneArc) {
          // Just crossed it with no prior arc — drop a resolved marker so a
          // chase can't start for a milestone already behind him.
          state.counter += 1
          state.arcs.push({
            id: makeId(state.counter),
            kind: 'milestoneWatch',
            actors: { playerIds: [pl.playerId], teamIds: [pl.teamId] },
            tension: 100,
            startedDay: inputs.day,
            startedYear: inputs.year,
            beats: [{ day: inputs.day, year: inputs.year, summary: `Reached ${milestone} career ${stat}` }],
            status: 'resolved',
            resolution: `Reached ${milestone} career ${stat}`,
          })
        }
      } else if (!existingMilestoneIds.has(pl.playerId) && !existingArc && milestone - currentVal <= MILESTONE_APPROACH_WINDOW) {
        // Approaching — create arc. Told once per milestone, however often the
        // arc is evicted and re-created.
        const toldKey = `${pl.playerId}|${stat}|${milestone}`
        const announced = (state.announced ??= [])
        const alreadyTold = announced.includes(toldKey)
        if (!alreadyTold) {
          markTold(state, toldKey)
        }
        const remaining = milestone - currentVal
        state.counter += 1
        const arc: Arc = {
          id: makeId(state.counter),
          kind: 'milestoneWatch',
          actors: { playerIds: [pl.playerId], teamIds: [pl.teamId] },
          tension: 50 + Math.round((1 - remaining / MILESTONE_APPROACH_WINDOW) * 40),
          startedDay: inputs.day,
          startedYear: inputs.year,
          beats: [
            {
              day: inputs.day,
              year: inputs.year,
              summary: `${remaining} away from ${milestone} career ${stat}`,
            },
          ],
          status: 'building',
        }
        state.arcs.push(arc)
        const fmt = (n: number): string => n.toLocaleString('en-US')
        const unit = remaining === 1 ? STAT_ONE[stat] ?? stat : stat
        const gap = `${NUM_WORD[remaining] ?? fmt(remaining)} more ${unit}`
        const bare = `${NUM_WORD[remaining] ?? fmt(remaining)} ${unit}`
        const msSlots: Record<string, string> = {
          name, namePoss: possessive(name), team: inputs.teamName(pl.teamId),
          milestone: fmt(milestone), current: fmt(currentVal), gap, bare, stat, statOne: STAT_ONE[stat] ?? stat,
        }
        // Another club's man counting down to 200 goals was 120 posts a season.
        // The crossing is announced for him only when it is historic, so the
        // countdown is too: 500 goals or 1,000 points. The GM's own men all count.
        const worthACountdown = closeness(inputs, pl.teamId) === 'own' ||
          (stat === 'goals' && milestone >= 500) || (stat === 'points' && milestone >= 1000)
        const msV = alreadyTold || !worthACountdown ? null : pickFresh(
          MILESTONE_APPROACH_POOL,
          { stat, band: remaining === 1 ? 'one' : remaining <= 3 ? 'close' : 'far' },
          `ms|${pl.playerId}|${stat}|${milestone}`, msSlots,
          { ledger: inputs.ledger ?? (state.used ??= []), year: inputs.year, day: inputs.day },
        )
        const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)
        if (msV) seeds.push({
          category: 'milestone',
          headline: cap(renderTemplate(msV.text, msSlots)),
          body: cap(renderTemplate(msV.text2 ?? '', msSlots)),
          playerId: pl.playerId,
          teamId: pl.teamId,
          // A8: the approach is anticipation. The milestone itself is the news,
          // and it fires on its own when he actually gets there.
          reach: 'ambient',
        })
      } else if (existingArc) {
        // Update the approach arc.
        const remaining = milestone - currentVal
        const summary = `${remaining} away from ${milestone} career ${stat}`
        addBeat(existingArc, inputs.day, inputs.year, summary)
        setTension(existingArc, Math.min(95, existingArc.tension + 6))
      }
    }
  }

  enforceCapInPlace(state)
}

/* ─────────────────────────── detector: cinderella / collapse ─────────────────────────── */

const OVERPERFORM_RANKS = 6   // ranked X spots above expected
const UNDERPERFORM_RANKS = 6
// ~12 games in. Before that the standings are noise, and a story that says a
// club is "beating all expectations" on day 11 is a coin flip in a nice suit.
const CINDERELLA_DAYS_MIN = 24
// Hysteresis: a story OPENS two places past the line it CLOSES at, so a club
// hovering at the boundary does not flap — the same team was announced as
// "beating all expectations" four times in one autumn.
const OPEN_MARGIN = 2

/** A club off its forecast: his own club and division, each chapter once a season.
 *  The rest of the league is in the quarter-season roundup (expectations.ts). */
function postClub(
  state: ArcsState, inputs: ArcInputs, seeds: NewsSeed[], what: 'cin' | 'cin2' | 'cinEnd' | 'col' | 'col2' | 'colEnd',
  pool: ContentVariant[], sd: ArcInputs['standingsDelta'][number], days: number,
): void {
  const near = closeness(inputs, sd.teamId)
  if (near === 'far' || (near === 'near' && what !== 'cin' && what !== 'col')) return
  // The end is a story only if the start was told.
  if (what.endsWith('End') && !state.announced?.includes(`${what.slice(0, 3)}|${sd.teamId}|${inputs.year}`)) return
  pushOnce(state, seeds, `${what}|${sd.teamId}|${inputs.year}`, () => {
    const name = inputs.teamName(sd.teamId)
    const expected = sd.expectedRank ?? sd.rank
    const f = inputs.clubFacts?.(sd.teamId)
    const slots: Record<string, string> = {
      name, namePoss: possessive(name), rank: ordinal(sd.rank), expected: ordinal(expected), gap: String(Math.abs(expected - sd.rank)), days: String(days),
      ...(f ? {
        record: f.record, clubPts: String(f.points), clubGp: String(f.gamesPlayed), gf: String(f.goalsFor), ga: String(f.goalsAgainst),
        streak: String(Math.abs(f.streak)), ...(f.topScorer ? { topName: f.topScorer.name, topPts: String(f.topScorer.points) } : {}),
      } : {}),
    }
    const factCtx = f ? { rec: true, top: f.topScorer !== undefined, gd: true, winning: f.streak >= 3, losing: f.streak <= -3 } : {}
    return {
      category: 'league', teamId: sd.teamId,
      ...composePost(state, inputs, { pool, key: `${what}|${sd.teamId}|${inputs.year}`, slots, factPool: CLUB_FACTS, factCtx, facts: 2 }),
    }
  })
}

function detectCinderellaCollapse(
  state: ArcsState,
  inputs: ArcInputs,
  seeds: NewsSeed[],
): void {
  const existingCinderella = new Map(
    state.arcs
      .filter(a => a.kind === 'cinderellaTeam' && a.status !== 'resolved')
      .map(a => [a.actors.teamIds[0], a]),
  )
  const existingCollapse = new Map(
    state.arcs
      .filter(a => a.kind === 'collapseTeam' && a.status !== 'resolved')
      .map(a => [a.actors.teamIds[0], a]),
  )

  for (const sd of inputs.standingsDelta) {
    if (sd.expectedRank === undefined) continue
    const overperforming = sd.rank <= sd.expectedRank - OVERPERFORM_RANKS
    const underperforming = sd.rank >= sd.expectedRank + UNDERPERFORM_RANKS

    // Cinderella.
    const cArc = existingCinderella.get(sd.teamId)
    if (cArc) {
      const daysRunning = inputs.day - cArc.startedDay
      if (!overperforming) {
        const summary = `Fell back to expected range (rank ${sd.rank})`
        addBeat(cArc, inputs.day, inputs.year, summary)
        cArc.status = 'resolved'
        cArc.resolution = summary
        postClub(state, inputs, seeds, 'cinEnd', CINDERELLA_ENDS_POOL, sd, daysRunning)
      } else {
        const summary = `Still ${sd.expectedRank - sd.rank} places above expected rank`
        addBeat(cArc, inputs.day, inputs.year, summary)
        const prevTension = cArc.tension
        setTension(cArc, Math.min(95, cArc.tension + 4))
        if (
          prevTension < TENSION_THRESHOLD_HIGH && cArc.tension >= TENSION_THRESHOLD_HIGH
        ) {
          postClub(state, inputs, seeds, 'cin2', CINDERELLA_POOL, sd, daysRunning)
        }
      }
    } else if (sd.rank <= sd.expectedRank - OVERPERFORM_RANKS - OPEN_MARGIN && inputs.day >= CINDERELLA_DAYS_MIN) {
      state.counter += 1
      const arc: Arc = {
        id: makeId(state.counter),
        kind: 'cinderellaTeam',
        actors: { playerIds: [], teamIds: [sd.teamId] },
        tension: 45,
        startedDay: inputs.day,
        startedYear: inputs.year,
        beats: [
          {
            day: inputs.day,
            year: inputs.year,
            summary: `Ranked ${sd.rank}, expected ${sd.expectedRank} — ${sd.expectedRank - sd.rank} above projection`,
          },
        ],
        status: 'building',
      }
      state.arcs.push(arc)
      postClub(state, inputs, seeds, 'cin', CINDERELLA_POOL, sd, 0)
    }

    // Collapse.
    const colArc = existingCollapse.get(sd.teamId)
    if (colArc) {
      const daysRunning = inputs.day - colArc.startedDay
      if (!underperforming) {
        const summary = `Climbed back to expected range (rank ${sd.rank})`
        addBeat(colArc, inputs.day, inputs.year, summary)
        colArc.status = 'resolved'
        colArc.resolution = summary
        postClub(state, inputs, seeds, 'colEnd', COLLAPSE_ENDS_POOL, sd, daysRunning)
      } else {
        const summary = `Still ${sd.rank - sd.expectedRank} places below expected rank`
        addBeat(colArc, inputs.day, inputs.year, summary)
        const prevTension = colArc.tension
        setTension(colArc, Math.min(95, colArc.tension + 4))
        if (
          prevTension < TENSION_THRESHOLD_HIGH && colArc.tension >= TENSION_THRESHOLD_HIGH
        ) {
          postClub(state, inputs, seeds, 'col2', COLLAPSE_TEAM_POOL, sd, daysRunning)
        }
      }
    } else if (sd.rank >= sd.expectedRank + UNDERPERFORM_RANKS + OPEN_MARGIN && inputs.day >= CINDERELLA_DAYS_MIN) {
      state.counter += 1
      const arc: Arc = {
        id: makeId(state.counter),
        kind: 'collapseTeam',
        actors: { playerIds: [], teamIds: [sd.teamId] },
        tension: 45,
        startedDay: inputs.day,
        startedYear: inputs.year,
        beats: [
          {
            day: inputs.day,
            year: inputs.year,
            summary: `Ranked ${sd.rank}, expected ${sd.expectedRank} — ${sd.rank - sd.expectedRank} below projection`,
          },
        ],
        status: 'building',
      }
      state.arcs.push(arc)
      postClub(state, inputs, seeds, 'col', COLLAPSE_TEAM_POOL, sd, 0)
    }
  }

  enforceCapInPlace(state)
}

/* ─────────────────────────── detector: rookie race ─────────────────────────── */

const ROOKIE_RACE_SEASON_FRACTION = 0.6   // last 40% of season
const ROOKIE_RACE_GAP_MAX = 5             // within 5 points

/** Posted once a season, when it opens. The leaders come from the whole league
 *  (`topRookies`): the rookies who happened to dress tonight are not the race. */
function detectRookieRace(
  state: ArcsState,
  inputs: ArcInputs,
  seeds: NewsSeed[],
): void {
  const lateSeason = inputs.day / inputs.seasonLength >= ROOKIE_RACE_SEASON_FRACTION
  if (!lateSeason) return

  const rookies: Array<{ playerId: string; teamId: string }> = inputs.topRookies?.() ?? inputs.playerLines.filter(pl => pl.isRookie)
  if (rookies.length < 2) return

  // Gather season totals for all rookies.
  const rookieStats = rookies.map(pl => ({
    ...pl,
    totals: inputs.seasonTotals(pl.playerId),
  }))

  // Sort by points desc.
  rookieStats.sort((a, b) => b.totals.points - a.totals.points)

  const leader = rookieStats[0]
  const second = rookieStats[1]
  if (!leader || !second) return

  const gap = leader.totals.points - second.totals.points
  if (gap > ROOKIE_RACE_GAP_MAX) return

  const existing = state.arcs.find(
    a => a.kind === 'rookieRace' && a.status !== 'resolved',
  )

  if (existing) {
    const summary = `${inputs.playerName(leader.playerId)} leads ${leader.totals.points}–${second.totals.points} (${gap}-pt gap)`
    addBeat(existing, inputs.day, inputs.year, summary)
    setTension(existing, Math.min(98, existing.tension + 6))
  } else {
    // Create the arc.
    state.counter += 1
    const arc: Arc = {
      id: makeId(state.counter),
      kind: 'rookieRace',
      actors: {
        playerIds: rookieStats.slice(0, 3).map(r => r.playerId),
        teamIds: [...new Set(rookieStats.slice(0, 3).map(r => r.teamId))],
      },
      tension: 55,
      startedDay: inputs.day,
      startedYear: inputs.year,
      beats: [
        {
          day: inputs.day,
          year: inputs.year,
          summary: `${inputs.playerName(leader.playerId)} leads ${leader.totals.points}–${second.totals.points}`,
        },
      ],
      status: 'building',
    }
    state.arcs.push(arc)
    pushOnce(state, seeds, `rookies|${inputs.year}`, () => {
      const a = inputs.playerName(leader.playerId)
      const b = inputs.playerName(second.playerId)
      const slots = { a, b, ap: String(leader.totals.points), bp: String(second.totals.points), ag: String(leader.totals.gamesPlayed), bg: String(second.totals.gamesPlayed) }
      return {
        category: 'league',
        ...composePost(state, inputs, { pool: ROOKIE_RACE_POOL, ctx: { tied: gap === 0 }, key: `rookies|${inputs.year}`, slots }),
        playerId: leader.playerId,
      }
    })
  }

  enforceCapInPlace(state)
}

/* ─────────────────────────── detector: goalie duel ─────────────────────────── */

/**
 * goalieDuel: two goalies on teams playing today are both on hot runs
 * (e.g. both in top-N SV% over last N games). Since per-game goalie splits
 * aren't in ArcInputs, this detector triggers when the result data shows a
 * low-scoring game (both teams held to 1 goal or fewer) — the implicit
 * narrative that the goalies were dominant. Tracked, never posted: a tight score
 * says nothing about either goalie.
 */
function detectGoalieDuel(
  state: ArcsState,
  inputs: ArcInputs,
  rng: Rng,
): void {
  const existing = state.arcs.find(
    a => a.kind === 'goalieDuel' && a.status !== 'resolved',
  )

  // Find low-scoring, closely contested games today.
  const duels = inputs.results.filter(
    r => r.goalsFor <= 2 && r.goalsAgainst <= 2,
  )
  if (duels.length === 0) {
    // No duel today — tick down existing arc.
    if (existing) {
      setTension(existing, existing.tension - 10)
      if (existing.tension <= 10) {
        const summary = `Duel arc faded without further drama`
        addBeat(existing, inputs.day, inputs.year, summary)
        existing.status = 'resolved'
        existing.resolution = summary
      }
    }
    return
  }

  // Pick one duel to spotlight (rng keeps it deterministic).
  const duel = rng.pick(duels)
  const homeTeam = inputs.teamName(duel.teamId)
  const awayTeam = inputs.teamName(duel.oppId)

  if (existing) {
    const summary = `Another low-scoring battle: ${homeTeam} ${duel.goalsFor}–${duel.goalsAgainst} ${awayTeam}`
    addBeat(existing, inputs.day, inputs.year, summary)
    setTension(existing, Math.min(95, existing.tension + 8))
  } else if (rng.chance(0.4)) {
    // Only create ~40% of the time to avoid noise.
    state.counter += 1
    const arc: Arc = {
      id: makeId(state.counter),
      kind: 'goalieDuel',
      actors: { playerIds: [], teamIds: [duel.teamId, duel.oppId] },
      tension: 35,
      startedDay: inputs.day,
      startedYear: inputs.year,
      beats: [
        {
          day: inputs.day,
          year: inputs.year,
          summary: `${homeTeam} ${duel.goalsFor}–${duel.goalsAgainst} ${awayTeam} — goalies dominate`,
        },
      ],
      status: 'building',
    }
    state.arcs.push(arc)
  }

  enforceCapInPlace(state)
}

/* ─────────────────────────── main tick ─────────────────────────── */

export interface TickArcsArgs {
  state: ArcsState
  inputs: ArcInputs
  rng: Rng
}

export interface TickArcsResult {
  newsSeeds: NewsSeed[]
}

/**
 * Main entry point. Call once per match day after all results for the day are
 * resolved. Returns news seeds; mutates state in-place.
 *
 * Deterministic: given the same state + inputs + rng sequence, always produces
 * the same output.
 */
/* ─────────────────────── relationship arc resolution ─────────────────────── */

const FEUD_COOL_PER_DAY = 1.5
const FEUD_BOILOVER_TENSION = 78
const FEUD_COOLED_TENSION = 12
const REL_MIN_AGE_DAYS = 8
const MENTORSHIP_RESOLVE_DAYS = 55

/**
 * feud/mentorship arcs are seeded by events (locker room, press), not game data,
 * and before this they never ended — lingering forever with a generic annual
 * beat. Here they finally RESOLVE in the feed: a feud's tension bleeds off each
 * match day, so it cools to peace if it isn't re-stoked, or boils over if repeated
 * flare-ups push it past the boil-over line; a mentorship runs its course once the
 * protégé has had a full run. Each resolves exactly once (resolveArc is idempotent).
 */
function tickRelationshipArcs(state: ArcsState, inputs: ArcInputs, seeds: NewsSeed[]): void {
  const ageDays = (a: Arc): number =>
    (inputs.year - a.startedYear) * Math.max(1, inputs.seasonLength) + (inputs.day - a.startedDay)
  const pairNames = (a: Arc): string => {
    const names = a.actors.playerIds.map(id => inputs.playerName(id)).filter(Boolean)
    if (names.length >= 2) return `${names[0]} and ${names[1]}`
    return names[0] ?? 'two teammates'
  }
  for (const arc of state.arcs) {
    if (arc.status === 'resolved') continue
    if (arc.kind === 'feud') {
      setTension(arc, arc.tension - FEUD_COOL_PER_DAY)
      if (arc.tension >= FEUD_BOILOVER_TENSION) {
        resolveArc(state, arc.id, `The feud between ${pairNames(arc)} boiled over — a locker-room blow-up the staff had to step in on.`, inputs.day, inputs.year)
        seeds.push({
          category: 'league',
          headline: `Locker-room feud boils over`,
          body: `The simmering feud involving ${pairNames(arc)} finally erupted — a confrontation the coaching staff had to break up. The room will need to reset.`,
          playerId: arc.actors.playerIds[0],
          teamId: arc.actors.teamIds[0],
        })
      } else if (arc.tension <= FEUD_COOLED_TENSION && ageDays(arc) >= REL_MIN_AGE_DAYS) {
        resolveArc(state, arc.id, `${pairNames(arc)} have put their differences behind them.`, inputs.day, inputs.year)
        seeds.push({
          category: 'league',
          headline: `A locker-room feud cools`,
          body: `Whatever was brewing between ${pairNames(arc)} has settled — teammates say the two have made their peace.`,
          playerId: arc.actors.playerIds[0],
          teamId: arc.actors.teamIds[0],
        })
      }
    } else if (arc.kind === 'mentorship') {
      if (ageDays(arc) >= MENTORSHIP_RESOLVE_DAYS) {
        resolveArc(state, arc.id, `The mentorship linking ${pairNames(arc)} has run its course — the young player has found his feet.`, inputs.day, inputs.year)
        seeds.push({
          category: 'league',
          headline: `A mentorship pays off`,
          body: `The partnership between ${pairNames(arc)} has borne fruit — the mentorship that shaped the youngster's season has run its course.`,
          playerId: arc.actors.playerIds[0],
          teamId: arc.actors.teamIds[0],
        })
      }
    }
  }
}

export function tickArcs({ state, inputs, rng }: TickArcsArgs): TickArcsResult {
  const seeds: NewsSeed[] = []

  detectHotStreak(state, inputs, seeds)
  detectColdSpell(state, inputs, seeds)
  detectBreakoutBust(state, inputs, seeds)
  detectMilestone(state, inputs, seeds)
  detectCinderellaCollapse(state, inputs, seeds)
  detectRookieRace(state, inputs, seeds)
  detectGoalieDuel(state, inputs, rng)
  tickRelationshipArcs(state, inputs, seeds)

  // Final cap enforcement across all detectors.
  enforceCapInPlace(state)

  // A reader can absorb only so much per match day: cap the day's arc news.
  // The GM's own club goes first, then detector order, so the cap drops the
  // least vital; a post it drops was never told and may come back tomorrow.
  if (seeds.length > 4) {
    const own = (x: NewsSeed): number => (x.teamId !== undefined && closeness(inputs, x.teamId) === 'own' ? 0 : 1)
    const ranked = seeds.map((x, i) => ({ x, i })).sort((a, b) => own(a.x) - own(b.x) || a.i - b.i).map((e) => e.x)
    seeds.splice(0, seeds.length, ...ranked.slice(0, 4))
  }
  for (const x of seeds) {
    const key = TOLD.get(x)
    if (key !== undefined) markTold(state, key)
  }

  return { newsSeeds: seeds }
}
